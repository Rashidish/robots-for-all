-- Inventory IN-a3b (spec docs/specs/inventory.md IN-4, IN-4a): staff notices by email, by opt-in.
--   * Each adult who is staff of an organisation chooses, per kind of notice, whether it also comes
--     by email. Nothing is emailed until they tick it; unticking stops it at once. Running low is
--     the first kind; event notices (EV-82) and back-office alerts (RS-g3) add theirs later.
--   * The notify service (apps/notify) sends one plain-text email per staff message, while the
--     message would still show in the staff inbox (still an admin, the inventory module on) and
--     its alert is still open. A message older than two days is not emailed any more.
--   * Capped like other messages: at most 5 running-low emails an adult a day (the inbox itself
--     keeps its cap of 20); the rest stay in the inbox. No WhatsApp or SMS until the priced
--     channels exist.
--   * The email holds the item's name, place and numbers as they are when it is sent, and the
--     organisation's name; nothing about a learner. The adult's email address is the one they
--     signed in with; nothing new is collected.

create table public.staff_notice_email (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('running_low')),
  at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.staff_notice_email enable row level security;
revoke all on public.staff_notice_email from public, anon, authenticated;

alter table public.staff_messages add column emailed_at timestamptz;
create index staff_messages_emailed on public.staff_messages (user_id, emailed_at)
  where emailed_at is not null;

/** The adult's email choices for staff notices: { running_low: true | false }. */
create function public.my_staff_notice_email() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
begin
  return jsonb_build_object(
    'running_low', exists (select 1 from public.staff_notice_email e
                            where e.user_id = v_me and e.kind = 'running_low'));
end
$$;

/** Tick or untick email for one kind of staff notice. Staff of an organisation only. */
create function public.set_staff_notice_email(p_kind text, p_on boolean) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
begin
  if p_kind is null or p_kind not in ('running_low') then
    raise exception 'unknown kind of notice' using errcode = '22023';
  end if;
  if p_on then
    if not exists (select 1 from public.organisation_staff s where s.user_id = v_me) then
      raise exception 'only staff of an organisation get staff notices' using errcode = '42501';
    end if;
    insert into public.staff_notice_email (user_id, kind) values (v_me, p_kind)
      on conflict do nothing;
  else
    delete from public.staff_notice_email where user_id = v_me and kind = p_kind;
  end if;
  return p_on;
end
$$;

/**
 * Staff emails due (service role, the notify service): running-low messages of adults who ticked
 * email, not yet emailed, at most two days old, while they would still show in the inbox and the
 * alert is open; at most 5 an adult a day, counting those already sent.
 */
create function public.staff_mail_due()
returns table (id bigint, email text, organisation text, item_kind text, part text, name text,
               place text, quantity integer, reorder_level integer)
language sql stable security definer
set search_path = ''
as $$
  select x.id, x.email, x.organisation, x.item_kind, x.part, x.name, x.place, x.quantity,
         x.reorder_level
    from (
      select m.id, u.email::text as email, o.name as organisation, i.kind::text as item_kind,
             i.part, i.name, i.place, i.quantity::integer, a.reorder_level::integer, m.at,
             row_number() over (partition by m.user_id order by m.at) as n,
             (select count(*) from public.staff_messages s2
               where s2.user_id = m.user_id and s2.kind = 'running_low'
                 and s2.emailed_at > now() - interval '1 day') as sent
        from public.staff_messages m
        join public.staff_notice_email e on e.user_id = m.user_id and e.kind = m.kind
        join auth.users u on u.id = m.user_id
        join public.organisations o on o.id = m.organisation_id
        join public.inventory_alerts a on a.id = m.alert_id
        join public.inventory_items i on i.id = a.item_id
       where m.kind = 'running_low' and m.emailed_at is null
         and m.at > now() - interval '2 days'
         and u.email is not null
         and a.seen_at is null and i.low_alerted
         and exists (select 1 from public.organisation_staff s
                      where s.organisation_id = m.organisation_id and s.user_id = m.user_id
                        and s.role::text = 'admin')
         and public.module_on('inventory', m.organisation_id)
    ) as x
   where x.n + x.sent <= 5
   order by x.at
   limit 50
$$;

/** The notify service reports one staff email sent. Service role only. */
create function public.staff_mail_sent(p_id bigint) returns void
language sql security definer
set search_path = ''
as $$
  update public.staff_messages set emailed_at = now() where id = p_id and emailed_at is null
$$;

revoke all on function public.my_staff_notice_email(), public.set_staff_notice_email(text, boolean),
  public.staff_mail_due(), public.staff_mail_sent(bigint)
  from public, anon, authenticated;
grant execute on function public.my_staff_notice_email(), public.set_staff_notice_email(text, boolean)
  to authenticated;
grant execute on function public.staff_mail_due(), public.staff_mail_sent(bigint) to service_role;
