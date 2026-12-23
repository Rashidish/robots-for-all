-- Inventory IN-a3a (spec docs/specs/inventory.md IN-4, IN-4a): the staff inbox, with running-low
-- alerts first.
--   * One in-app inbox for adults acting as staff (teachers, coaches, organisation and centre
--     admins, foundation staff, event organisers), separate from the parents' inbox and its
--     consents (parent_messages, migration 0062). Each message is for one adult and one
--     organisation, of one kind; running-low alerts are the first kind. Event notices (event
--     builder EV-82) and back-office alerts (RS-g3) add their own kinds later.
--   * Running low (IN-4): when a consumable raises an alert (migration 0243), each admin of its
--     organisation gets one message. The message holds no words of its own: the inbox reads the
--     item's name, place and quantity as they are now, so it never keeps a stale or personal copy.
--     When the item is filled again or an admin marks the alert seen, the message shows as done.
--   * The inbox shows a message only while its adult is still an admin of the organisation and
--     the inventory module is on for it; switching the module off hides them (IN-13).
--   * Capped like other messages: at most 20 running-low messages per adult a day; past that the
--     alert stays on the inventory page only. Email by opt-in comes with IN-a3b; no WhatsApp or SMS.
-- Nothing here names a learner.

create table public.staff_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  kind text not null check (kind in ('running_low')),
  -- For running_low: the alert it came from (its item, quantity and reorder level).
  alert_id bigint references public.inventory_alerts (id) on delete cascade,
  at timestamptz not null default now(),
  read_at timestamptz,
  check (kind <> 'running_low' or alert_id is not null),
  unique (user_id, alert_id)
);
create index staff_messages_user on public.staff_messages (user_id, at desc);
alter table public.staff_messages enable row level security;
revoke all on public.staff_messages from public, anon, authenticated;

/** A new running-low alert: one message for each admin of the organisation, capped a day. */
create function public.staff_inbox_running_low() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.staff_messages (user_id, organisation_id, kind, alert_id)
  select s.user_id, new.organisation_id, 'running_low', new.id
    from public.organisation_staff s
   where s.organisation_id = new.organisation_id and s.role = 'admin'
     and (select count(*) from public.staff_messages m
           where m.user_id = s.user_id and m.kind = 'running_low'
             and m.at > now() - interval '1 day') < 20
  on conflict do nothing;
  return new;
end
$$;
revoke all on function public.staff_inbox_running_low() from public, anon, authenticated;

create trigger inventory_alerts_staff_inbox
  after insert on public.inventory_alerts
  for each row execute function public.staff_inbox_running_low();

/**
 * The adult's staff inbox, newest first (the last 90 days, at most 100): whether they are staff
 * of any organisation, and each message with its organisation's name and, for running low, the
 * item as it is now and whether the alert is done.
 */
create function public.my_staff_messages() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
begin
  return jsonb_build_object(
    'staff', exists (select 1 from public.organisation_staff s where s.user_id = v_me),
    'messages', coalesce((
      select jsonb_agg(x.r order by (x.r ->> 'at') desc)
        from (
          select jsonb_build_object(
                   'id', m.id, 'kind', m.kind, 'at', m.at, 'read', m.read_at is not null,
                   'organisation', o.name, 'organisation_id', o.id,
                   'item', jsonb_build_object('kind', i.kind, 'part', i.part, 'name', i.name,
                             'place', i.place, 'quantity', i.quantity),
                   'reorder_level', a.reorder_level,
                   'done', a.seen_at is not null or not i.low_alerted) as r
            from public.staff_messages m
            join public.organisations o on o.id = m.organisation_id
            join public.inventory_alerts a on a.id = m.alert_id
            join public.inventory_items i on i.id = a.item_id
           where m.user_id = v_me and m.at > now() - interval '90 days'
             and exists (select 1 from public.organisation_staff s
                          where s.organisation_id = m.organisation_id and s.user_id = v_me
                            and s.role = 'admin')
             and public.module_on('inventory', m.organisation_id)
           order by m.at desc
           limit 100) as x), '[]'::jsonb));
end
$$;

/** Mark one message read (p_id), or every message (p_id null). Returns how many changed. */
create function public.staff_messages_read(p_id bigint default null) returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
  v_n integer;
begin
  update public.staff_messages set read_at = now()
   where user_id = v_me and read_at is null and (p_id is null or id = p_id);
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

revoke all on function public.my_staff_messages(), public.staff_messages_read(bigint)
  from public, anon, authenticated;
grant execute on function public.my_staff_messages(), public.staff_messages_read(bigint)
  to authenticated;
