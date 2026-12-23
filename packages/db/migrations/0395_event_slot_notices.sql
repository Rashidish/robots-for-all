-- Event builder EV-ME, third part (EV-ME-c; docs/specs/event-builder.md EV-82; owner 2026-12-22).
--
-- EV-82: reminders to the team's adults. The same *On deck* and *You're next* notices the
--   learners get (EV-81, migration 0394), plus a **day-before notice** (the team's first planned
--   run with its table, the arrival time, the inspection time and, for those who hold it, the
--   team's event pass), to the team's teachers and coaches (or a guest team's coach) and each
--   member's parent or guardian. They go to the adult's in-app inbox (parent_messages, kind
--   'event_slot') and on by **email**; never WhatsApp or SMS (those come later as priced event
--   services, EV-47, each behind its own switch).
--   * Each adult can turn them off (set_event_slot_notices): nothing more is written for them,
--     and an email not yet sent is skipped.
--   * One note per adult, team, run and kind; the day-before note once per adult and team. On deck
--     and next go to adults only once the day is under way (a run planned within the hour).
--   * Made when the queue moves (the score trigger of 0394 calls event_remind_team, replaced
--     here) and by the notify service every five minutes (event_slot_queue_notes), which also
--     writes the day-before notes once a team's first run is within 24 hours.
--   * The note holds no learner's name: the team's nickname (or null while it waits for a
--     moderator, then "Team from <school>"), the event, the table, the run and the times only.
--   * Module event_my_event (migration 0392): switched off, nothing is written.
--   * The organiser sets the arrival and inspection times on the event day page (optional).
-- Threat notes:
--   * Who gets a note comes from the class staff, the guest team's coach and the members'
--     guardians as the database holds them; nobody can add themselves. An adult reads only their
--     own inbox (my_parent_messages, as before).
--   * The email goes to the address of the adult's own account, through apps/notify (the only
--     holder of the email provider's key); the weekly cap per parent and the back office's
--     channel switches and caps still apply. The sent marks are deleted 30 days after the event
--     closes.
--   * No location (EV-85): hall and table come from the programme only.

alter type public.parent_message_kind add value if not exists 'event_slot';

alter table public.competitions
  add column arrive_at timestamptz,
  add column inspection_at timestamptz;

-- Each note once.
create table public.event_slot_notes_sent (
  user_id uuid not null references auth.users (id) on delete cascade,
  team_id uuid not null references public.competition_teams (id) on delete cascade,
  kind text not null check (kind in ('on_deck', 'next', 'day_before')),
  run int not null default 0,
  sent_at timestamptz not null default now(),
  primary key (user_id, team_id, kind, run)
);
alter table public.event_slot_notes_sent enable row level security;
revoke all on public.event_slot_notes_sent from public, anon, authenticated;

-- Adults who turned the notices off (EV-82: each adult can).
create table public.event_slot_notices_off (
  user_id uuid primary key references auth.users (id) on delete cascade,
  off_at timestamptz not null default now()
);
alter table public.event_slot_notices_off enable row level security;
revoke all on public.event_slot_notices_off from public, anon, authenticated;

/** The event's arrival and inspection times (the organiser only), or null. */
create function public.event_arrival(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when public.confirms_results(p_comp) then
    (select jsonb_build_object('arrive', c.arrive_at, 'inspection', c.inspection_at)
       from public.competitions c where c.id = p_comp) end
$$;

/** Sets the arrival and inspection times for the day-before notice (the organiser; null clears). */
create function public.set_event_arrival(p_comp uuid, p_arrive timestamptz, p_inspection timestamptz)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets the arrival times' using errcode = '42501';
  end if;
  update public.competitions set arrive_at = p_arrive, inspection_at = p_inspection
   where id = p_comp;
  perform public.write_audit('competitions.arrival', 'competition:' || p_comp, null,
    jsonb_build_object('arrive', p_arrive, 'inspection', p_inspection), null);
end
$$;

/**
 * The team's adults who get its notices: its class's teachers and coaches, a guest team's coach,
 * and each member's parents and guardians; never one who turned the notices off. pass says
 * whether the adult holds the team's event pass (staff and the guest coach).
 */
create function public.event_team_adults(p_team uuid)
returns table (user_id uuid, pass boolean)
language sql stable security definer
set search_path = ''
as $$
  with staff as (
    select s.user_id from public.competition_teams t
      join public.class_staff s on s.class_id = t.class_id
     where t.id = p_team
    union
    select g.coach_user_id from public.competition_teams t
      join public.guest_teams g on g.id = t.guest_team_id
     where t.id = p_team and g.status = 'approved'
  ), parents as (
    select g.user_id from public.competition_team_members m
      join public.learner_guardians g on g.learner_id = m.learner_id
     where m.team_id = p_team
  ), everyone as (
    select s.user_id, true as pass from staff s
    union all
    select p.user_id, false from parents p
  )
  select e.user_id, bool_or(e.pass)
    from everyone e
   where not exists (select 1 from public.event_slot_notices_off o where o.user_id = e.user_id)
   group by e.user_id
$$;

/** Writes one note to each of the team's adults who hasn't had it (kind, run once each). */
create function public.event_tell_team_adults(
  p_comp uuid, p_team uuid, p_kind text, p_run int, p_extra jsonb
) returns int
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  n int;
begin
  with who as (
    select a.user_id, a.pass from public.event_team_adults(p_team) a
  ), sent as (
    insert into public.event_slot_notes_sent (user_id, team_id, kind, run)
    select w.user_id, p_team, p_kind, coalesce(p_run, 0) from who w
    on conflict do nothing
    returning user_id
  ), written as (
    insert into public.parent_messages (user_id, kind, body, language)
    select w.user_id, 'event_slot'::text::public.parent_message_kind,
           (jsonb_build_object('c', p_comp, 'n', p_kind)
              || public.event_team_label(p_team)
              || coalesce(p_extra, '{}'::jsonb)
              || case when p_kind = 'day_before' then jsonb_build_object('pass', w.pass)
                      else '{}'::jsonb end)::text,
           'en'
      from who w join sent s using (user_id)
    returning 1
  )
  select count(*)::int into n from written;
  return n;
end
$$;

/**
 * As in 0394 (EV-81), and the team's adults get the same notice (EV-82): *On deck* when two or
 * more teams but no more than the on deck count are before its next run, *You're next* when one
 * or none is. Nothing while the event is off or My event is off.
 */
create or replace function public.event_remind_team(p_comp uuid, p_team uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_next jsonb;
  v_before int;
  v_deck int;
  v_kind text;
begin
  if not public.event_is_on(p_comp) or not public.event_module_on(p_comp, 'event_my_event') then
    return;
  end if;
  v_next := public.event_team_next(p_comp, p_team);
  if v_next is null then
    return;
  end if;
  v_before := (v_next ->> 'before')::int;
  select c.on_deck_teams into v_deck from public.competitions c where c.id = p_comp;
  v_kind := case when v_before <= 1 then 'next'
                 when v_before <= greatest(1, v_deck) then 'on_deck' end;
  if v_kind is null then
    return;
  end if;
  insert into public.learner_event_notices (learner_id, competition_id, kind, arena, run)
  select m.learner_id, p_comp, v_kind, (v_next ->> 'arena')::int, (v_next ->> 'run')::int
    from public.competition_team_members m
   where m.team_id = p_team and m.competition_id = p_comp
  on conflict do nothing;
  -- Adults only once the day is under way (a run planned within the hour), so a team first in
  -- the queue isn't told *You're next* the evening before; the day-before notice is theirs then.
  if not exists (select 1 from public.competition_schedule s
                  where s.competition_id = p_comp and s.kind = 'run'
                    and s.starts_at <= now() + interval '1 hour') then
    return;
  end if;
  perform public.event_tell_team_adults(p_comp, p_team, v_kind, (v_next ->> 'run')::int,
    jsonb_build_object('table', (v_next ->> 'arena')::int, 'run', (v_next ->> 'run')::int,
      'before', v_before));
end
$$;

/**
 * The job (service role, every five minutes, apps/notify): the day-before notes for teams whose
 * first planned run is within the next 24 hours, and the on deck and next notes of events that
 * are on (so a team first in the queue is told without a score). Deletes sent marks 30 days after
 * their event closed. Returns how many notes were written.
 */
create function public.event_slot_queue_notes() returns int
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  n int := 0;
  v_row record;
begin
  delete from public.event_slot_notes_sent x
   using public.competition_teams t, public.competitions c
   where t.id = x.team_id and c.id = t.competition_id
     and c.closes_at < now() - interval '30 days';

  for v_row in
    select f.competition_id, f.team_id, f.arena, f.starts_at, c.arrive_at, c.inspection_at,
           c.venue
      from (
        select distinct on (s.team_id) s.competition_id, s.team_id, s.arena, s.starts_at
          from public.competition_schedule s
         where s.kind = 'run' and s.team_id is not null
         order by s.team_id, s.starts_at, s.arena, s.slot) f
      join public.competitions c on c.id = f.competition_id
     where f.starts_at > now() and f.starts_at <= now() + interval '24 hours'
       and c.status <> 'draft'
       and public.event_module_on(c.id, 'event_my_event')
  loop
    n := n + public.event_tell_team_adults(v_row.competition_id, v_row.team_id, 'day_before', 0,
      jsonb_build_object('table', v_row.arena, 'at', v_row.starts_at,
        'arrive', v_row.arrive_at, 'inspection', v_row.inspection_at, 'venue', v_row.venue));
  end loop;

  for v_row in
    select distinct s.competition_id, s.team_id
      from public.competition_schedule s
      join public.competitions c on c.id = s.competition_id
     where s.kind = 'run' and s.team_id is not null and c.status <> 'draft'
       and s.starts_at > now() - interval '12 hours' and s.starts_at < now() + interval '36 hours'
  loop
    perform public.event_remind_team(v_row.competition_id, v_row.team_id);
  end loop;
  return n;
end
$$;

/** Whether the signed-in adult gets event notices, and whether they have had any (account page). */
create function public.my_event_slot_notices() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when public.current_adult() is null then null else jsonb_build_object(
    'on', not exists (select 1 from public.event_slot_notices_off o
                       where o.user_id = public.current_adult()),
    'notes', (select count(*)::int from public.parent_messages m
               where m.user_id = public.current_adult() and m.kind::text = 'event_slot')) end
$$;

/** Turns the signed-in adult's event notices on or off (EV-82). */
create function public.set_event_slot_notices(p_on boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
begin
  if coalesce(p_on, true) then
    delete from public.event_slot_notices_off o where o.user_id = v_user;
  else
    insert into public.event_slot_notices_off (user_id) values (v_user) on conflict do nothing;
    -- An email not yet sent stays in the inbox only.
    update public.parent_deliveries d set status = 'skipped', error = 'notices off',
           updated_at = now()
      from public.parent_messages m
     where m.id = d.message_id and m.user_id = v_user and m.kind::text = 'event_slot'
       and d.status = 'queued';
  end if;
end
$$;

/**
 * The next channel after those already tried, or null (the inbox keeps it). As in 0379, and an
 * event notice (EV-82) goes by email only, to the address of the adult's own account, whether or
 * not they chose channels as a parent, and never once they turned the notices off.
 */
create or replace function public.next_parent_channel(p_message uuid)
returns public.parent_channel
language sql stable security definer
set search_path = ''
as $$
  select x.c from (
    select 'email'::public.parent_channel as c, 0 as n
      from public.parent_messages m
      join auth.users u on u.id = m.user_id
     where m.id = p_message and m.kind::text = 'event_slot'
       and u.email is not null
       and not exists (select 1 from public.event_slot_notices_off o where o.user_id = m.user_id)
       and not exists (select 1 from public.parent_deliveries d
                        where d.message_id = p_message and d.channel = 'email')
    union all
    select o.c, o.n from public.parent_messages m
      join public.parent_settings s on s.user_id = m.user_id
      cross join lateral unnest(s.channels) with ordinality as o(c, n)
     where m.id = p_message and o.c <> 'inbox'
       and m.kind::text not in ('event_team', 'event_slot')
       and (m.kind::text <> 'live' or (s.live_reminders and o.c = 'whatsapp'))
       and not exists (select 1 from public.parent_deliveries d
                        where d.message_id = p_message and d.channel = o.c)
  ) x
  order by x.n
  limit 1
$$;

/**
 * Deliveries due now, as in 0189; an event notice's email (EV-82) needs no parent settings (a
 * teacher or coach has none), and is skipped once its adult turned the notices off.
 */
create or replace function public.notify_due(p_limit int default 50)
returns table (
  id uuid, message_id uuid, channel public.parent_channel, kind public.parent_message_kind,
  phone text, email text, body text, language text, lesson_id text, nickname text
)
language plpgsql security definer
set search_path = ''
as $$
declare r record;
begin
  -- Dropped since queueing: skip and move on.
  for r in
    select d.id, d.message_id from public.parent_deliveries d
      join public.parent_messages m on m.id = d.message_id
      left join public.parent_settings s on s.user_id = m.user_id
     where d.status = 'queued'
       and case when m.kind::text = 'event_slot'
             then exists (select 1 from public.event_slot_notices_off o
                           where o.user_id = m.user_id)
             else not (d.channel = any (coalesce(s.channels, '{}'))) end
  loop
    update public.parent_deliveries x set status = 'skipped', error = 'channel dropped',
      updated_at = now() where x.id = r.id;
    perform public.queue_parent_delivery(r.message_id);
  end loop;
  -- The per-parent limit (PE-13): a parent already sent their messages for the last seven days
  -- gets this one in the inbox only.
  update public.parent_deliveries x set status = 'skipped', error = 'parent limit', updated_at = now()
    from public.parent_messages m
   where x.message_id = m.id and x.status = 'queued' and x.attempts = 0
     and (select count(*) from public.parent_deliveries d2
            join public.parent_messages m2 on m2.id = d2.message_id
           where m2.user_id = m.user_id and d2.sent_at > now() - interval '7 days'
             and d2.status in ('sent', 'delivered', 'read'))
         >= public.module_limit_value('parent_engagement.messages_per_parent_week');
  return query
  select d.id, d.message_id, d.channel, m.kind,
         case when d.channel in ('whatsapp', 'sms') then s.phone end,
         case when d.channel = 'email' then u.email::text end,
         m.body, m.language, m.lesson_id,
         case when s.show_nickname then l.nickname end
    from public.parent_deliveries d
    join public.parent_messages m on m.id = d.message_id
    left join public.parent_settings s on s.user_id = m.user_id
    join auth.users u on u.id = m.user_id
    left join public.learners l on l.id = m.learner_id
   where d.status = 'queued'
     and (s.user_id is not null or m.kind::text = 'event_slot')
   order by d.queued_at
   limit greatest(1, least(coalesce(p_limit, 50), 200));
end
$$;

revoke all on function public.event_arrival(uuid),
  public.set_event_arrival(uuid, timestamptz, timestamptz), public.event_team_adults(uuid),
  public.event_tell_team_adults(uuid, uuid, text, int, jsonb), public.event_slot_queue_notes(),
  public.my_event_slot_notices(), public.set_event_slot_notices(boolean)
  from public, anon, authenticated;
grant execute on function public.event_arrival(uuid),
  public.set_event_arrival(uuid, timestamptz, timestamptz), public.my_event_slot_notices(),
  public.set_event_slot_notices(boolean)
  to authenticated;
grant execute on function public.event_slot_queue_notes() to service_role;
