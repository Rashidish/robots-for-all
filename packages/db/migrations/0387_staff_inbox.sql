-- The staff inbox (inventory IN-a3a, IN-4a; public class): one in-app inbox for adults who aren't
-- acting as parents (organisation and centre admins, teachers, coaches, foundation staff, event
-- organisers), separate from the parents' inbox and its consents. Running-low alerts come first:
-- when a consumable falls to its reorder level (inventory_alerts, migration 0243), each admin of
-- the organisation gets a notice; when it is filled again or an admin marks the alert seen, the
-- notice is done for everyone. A family group's running-low alerts stay on its inventory page,
-- since its admins are parents. Each person chooses, per kind of notice, whether it also comes by
-- email (off until they tick it); the email itself is sent by the notify Worker (IN-a3b).
-- A notice holds only the item's name or catalogue part and the counts: never a learner.

/** One notice for one adult. */
create table public.staff_inbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  organisation_id uuid references public.organisations (id) on delete cascade,
  kind text not null check (kind in ('inventory_low')),
  -- The thing the notice is about: for inventory_low, the inventory_alerts row.
  ref bigint,
  params jsonb not null default '{}'::jsonb check (pg_column_size(params) <= 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  done_at timestamptz,
  -- Set by the notify Worker once the email is sent or skipped (IN-a3b).
  emailed_at timestamptz,
  unique (user_id, kind, ref)
);
create index staff_inbox_mine on public.staff_inbox (user_id, created_at desc);
create index staff_inbox_ref on public.staff_inbox (kind, ref) where done_at is null;

/** Which kinds of notice also come by email (IN-4a: email only for adults who opt in). */
create table public.staff_inbox_prefs (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('inventory_low')),
  email boolean not null default false,
  primary key (user_id, kind)
);

alter table public.staff_inbox enable row level security;
alter table public.staff_inbox_prefs enable row level security;
-- Everything goes through the functions below, which check who is asking.
revoke all on public.staff_inbox, public.staff_inbox_prefs from public, anon, authenticated;

-- --- Filling the inbox from running-low alerts -------------------------------------------------

/** A new running-low alert: a notice to each admin of the organisation (not a family group). */
create function public.staff_inbox_from_inventory_alert() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_item public.inventory_items;
begin
  if (select o.kind::text from public.organisations o where o.id = new.organisation_id) = 'family' then
    return new;
  end if;
  select * into v_item from public.inventory_items where id = new.item_id;
  insert into public.staff_inbox (user_id, organisation_id, kind, ref, params)
  select s.user_id, new.organisation_id, 'inventory_low', new.id,
         jsonb_strip_nulls(jsonb_build_object('item_id', new.item_id, 'name', v_item.name,
           'part', v_item.part, 'quantity', new.quantity, 'reorder_level', new.reorder_level))
    from public.organisation_staff s
   where s.organisation_id = new.organisation_id and s.role = 'admin'
  on conflict (user_id, kind, ref) do nothing;
  return new;
end
$$;

create trigger staff_inbox_from_inventory_alert
  after insert on public.inventory_alerts
  for each row execute function public.staff_inbox_from_inventory_alert();

/** An alert seen or filled again: its notices are done for everyone. */
create function public.staff_inbox_inventory_alert_done() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.staff_inbox set done_at = now()
   where kind = 'inventory_low' and ref = new.id and done_at is null;
  return new;
end
$$;

create trigger staff_inbox_inventory_alert_done
  after update of seen_at on public.inventory_alerts
  for each row when (old.seen_at is null and new.seen_at is not null)
  execute function public.staff_inbox_inventory_alert_done();

-- An admin who leaves the organisation takes no more of its notices with them.
create function public.staff_inbox_staff_left() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.staff_inbox
   where user_id = old.user_id and organisation_id = old.organisation_id;
  return old;
end
$$;

create trigger staff_inbox_staff_left
  after delete on public.organisation_staff
  for each row execute function public.staff_inbox_staff_left();

-- --- Calls ------------------------------------------------------------------------------------

/** The caller must be a signed-in adult. */
create function public.staff_inbox_me() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v uuid := public.current_adult();
begin
  if v is null then
    raise exception 'only adults have a staff inbox' using errcode = '42501';
  end if;
  return v;
end
$$;

/**
 * My notices: open ones, then done ones from the last 30 days, newest first (at most 50), with
 * the organisation's name, how many are unread and my email choices.
 */
create function public.staff_inbox_list() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me uuid := public.staff_inbox_me();
begin
  return jsonb_build_object(
    'notices', coalesce((
      select jsonb_agg(x.j order by x.open desc, x.created_at desc)
        from (
          select (n.done_at is null) as open, n.created_at,
                 jsonb_build_object('id', n.id, 'kind', n.kind, 'organisation_id', n.organisation_id,
                   'organisation', o.name, 'params', n.params, 'created_at', n.created_at,
                   'read', n.read_at is not null, 'done', n.done_at is not null) as j
            from public.staff_inbox n
            left join public.organisations o on o.id = n.organisation_id
           where n.user_id = v_me
             and (n.done_at is null or n.done_at > now() - interval '30 days')
           order by (n.done_at is null) desc, n.created_at desc
           limit 50) x), '[]'::jsonb),
    'unread', (select count(*) from public.staff_inbox n
                where n.user_id = v_me and n.read_at is null and n.done_at is null),
    'email', coalesce((select jsonb_object_agg(p.kind, p.email)
                         from public.staff_inbox_prefs p where p.user_id = v_me), '{}'::jsonb));
end
$$;

/** Mark one of my notices read (p_id) or all of them (null). */
create function public.staff_inbox_read(p_id bigint default null) returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.staff_inbox_me();
  v_n integer;
begin
  update public.staff_inbox set read_at = now()
   where user_id = v_me and read_at is null and (p_id is null or id = p_id);
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

/** Choose whether a kind of notice also comes by email. */
create function public.staff_inbox_set_email(p_kind text, p_email boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.staff_inbox_me();
begin
  if p_kind is null or p_kind not in ('inventory_low') then
    raise exception 'unknown kind of notice' using errcode = '22023';
  end if;
  insert into public.staff_inbox_prefs (user_id, kind, email)
  values (v_me, p_kind, coalesce(p_email, false))
  on conflict (user_id, kind) do update set email = excluded.email;
end
$$;

/** Done notices older than 90 days go (called by the notify run with the service role). */
create function public.staff_inbox_prune() returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.staff_inbox where done_at < now() - interval '90 days';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

revoke all on function public.staff_inbox_from_inventory_alert(),
  public.staff_inbox_inventory_alert_done(), public.staff_inbox_staff_left(),
  public.staff_inbox_me(), public.staff_inbox_list(), public.staff_inbox_read(bigint),
  public.staff_inbox_set_email(text, boolean), public.staff_inbox_prune()
  from public, anon, authenticated;
grant execute on function public.staff_inbox_list(), public.staff_inbox_read(bigint),
  public.staff_inbox_set_email(text, boolean)
  to authenticated;
grant execute on function public.staff_inbox_prune() to service_role;
