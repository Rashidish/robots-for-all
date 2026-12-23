-- Event builder EV-ME, third part (EV-ME-c1 and c2; docs/specs/event-builder.md EV-82).
--
-- EV-82: reminders to the team's adults. The team's teachers and coaches (the class's staff) and
--   each member's parent or guardian get, in their in-app inbox (parent_messages, kind
--   'event_slot'):
--     on_deck     the team is on deck (as the learners' notice, migration 0403),
--     next        the team is next,
--     day_before  the day before the team's first run: the table and planned time, when to arrive
--                 and when inspection is (minutes before it, from the organiser's settings
--                 below; the inbox works out the times), and, for the
--                 team's staff, a link to the team pass (EV-33; parents are told the pass is with
--                 the teacher or coach).
--   On deck and next are made with the learners' (when a run is scored and on the notify job's
--   five-minute round), but only once the team's next run is planned within two hours: a team
--   first in the queue the day before gets the day-before notice, not *You're next*. The
--   day-before notice goes from 16:00 South African time on the day before the first run.
--   Each adult gets each notice once (per team, kind and run), and can turn them all off.
-- The in-app inbox and email (EV-ME-c2): next_parent_channel leaves them out, so nothing goes by
--   WhatsApp or SMS (later priced services, EV-47); the notify service emails each notice to the
--   adult's account email while it is fresh (on deck and next for 30 minutes, the day before for
--   18 hours), unless the adult turned email off. Never to a learner (their notices are in 0403).
-- Nicknames only: the team's name (or null with its school while the name waits for a moderator,
--   as followers see it) and, for a parent, which child it is about (learner_id, shown by
--   nickname). Never a member list.
-- Threat notes:
--   * Only the team's class staff and its members' guardians get notices; the job reads them at
--     the time, so a teacher who left the class or a guardian removed gets nothing more.
--   * Who turned notices or their email off is kept per adult only, read only by them.
--   * The email holds what the inbox note holds (the team's nickname, table and times, the child's
--     nickname for a parent) and goes only to the account's own email address.
--   * The organiser's arrival and inspection times are minutes before the slot, nothing personal;
--     changes are audited.
--   * Making notices never stops a score being saved (the 0403 trigger swallows errors).

alter type public.parent_message_kind add value if not exists 'event_slot';

alter table public.competitions
  add column arrive_minutes smallint not null default 30 check (arrive_minutes between 0 and 240),
  add column inspection_minutes smallint check (inspection_minutes between 0 and 240);

/** The organiser's day-before times: minutes before a team's first run to arrive and inspect. */
create function public.event_day_before_times(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when public.confirms_results(p_comp) then
    (select jsonb_build_object('arrive', c.arrive_minutes, 'inspect', c.inspection_minutes)
       from public.competitions c where c.id = p_comp) end
$$;

/** Sets them (the organiser): arrive 0 to 240 minutes before; inspection the same, or none. */
create function public.set_event_day_before_times(p_comp uuid, p_arrive int, p_inspect int)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets these times' using errcode = '42501';
  end if;
  if p_arrive is null or p_arrive not between 0 and 240
     or (p_inspect is not null and p_inspect not between 0 and 240) then
    raise exception 'times are 0 to 240 minutes before the run' using errcode = '22023';
  end if;
  update public.competitions set arrive_minutes = p_arrive, inspection_minutes = p_inspect
   where id = p_comp;
  perform public.write_audit('competitions.day_before_times', 'competition:' || p_comp, null,
    jsonb_build_object('arrive', p_arrive, 'inspect', p_inspect), null);
end
$$;

-- Adults who turned the notices off (EV-82: each adult can).
create table public.event_slot_notices_off (
  user_id uuid primary key references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.event_slot_notices_off enable row level security;
revoke all on public.event_slot_notices_off from public, anon, authenticated;

-- Each notice once per adult, team, kind and run (day_before: run 0).
create table public.event_slot_notes_sent (
  team_id uuid not null references public.competition_teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  note text not null check (note in ('on_deck', 'next', 'day_before')),
  run int not null default 0,
  sent_at timestamptz not null default now(),
  primary key (team_id, user_id, note, run)
);
alter table public.event_slot_notes_sent enable row level security;
revoke all on public.event_slot_notes_sent from public, anon, authenticated;

-- Adults who want the notices in the inbox only (EV-ME-c2).
create table public.event_slot_email_off (
  user_id uuid primary key references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.event_slot_email_off enable row level security;
revoke all on public.event_slot_email_off from public, anon, authenticated;

-- Each notice emailed once.
create table public.event_slot_mailed (
  message_id uuid primary key references public.parent_messages (id) on delete cascade,
  sent_at timestamptz not null default now()
);
alter table public.event_slot_mailed enable row level security;
revoke all on public.event_slot_mailed from public, anon, authenticated;

/**
 * The adults a team's notices go to: the class's staff (no learner) and each member's guardians
 * (with the child), less those who turned notices off.
 */
create function public.event_team_adults(p_team uuid)
returns table (user_id uuid, learner_id uuid, staff boolean)
language sql stable security definer
set search_path = ''
as $$
  select s.user_id, null::uuid, true
    from public.competition_teams t
    join public.class_staff s on s.class_id = t.class_id
   where t.id = p_team
     and not exists (select 1 from public.event_slot_notices_off o where o.user_id = s.user_id)
  union
  select g.user_id, g.learner_id, false
    from public.competition_team_members m
    join public.learner_guardians g on g.learner_id = m.learner_id
   where m.team_id = p_team
     and not exists (select 1 from public.event_slot_notices_off o where o.user_id = g.user_id)
     and not exists (select 1 from public.competition_teams t
                       join public.class_staff s on s.class_id = t.class_id
                      where t.id = p_team and s.user_id = g.user_id)
$$;

/** Writes one note to each of the team's adults, once each. */
create function public.event_note_adults(p_comp uuid, p_team uuid, p_note text, p_run int,
  p_extra jsonb)
returns int
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  n int;
begin
  with a as (
    select * from public.event_team_adults(p_team)
  ), sent as (
    insert into public.event_slot_notes_sent (team_id, user_id, note, run)
    select distinct p_team, a.user_id, p_note, p_run from a
    on conflict do nothing
    returning user_id
  ), written as (
    insert into public.parent_messages (user_id, kind, learner_id, body, language)
    select distinct on (a.user_id) a.user_id, 'event_slot'::text::public.parent_message_kind,
           a.learner_id,
           (jsonb_build_object('c', p_comp, 'n', p_note, 'staff', a.staff)
              || public.event_team_label(p_team) || coalesce(p_extra, '{}'::jsonb))::text,
           'en'
      from a join sent s on s.user_id = a.user_id
     order by a.user_id, a.staff desc
    returning 1
  )
  select count(*)::int into n from written;
  return n;
end
$$;

/**
 * Makes the reminders a team is due now (EV-81, EV-82): as in 0403 for each member, and, once its
 * next run is planned within two hours, the same notice for the team's adults.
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
  if (v_next ->> 'planned')::timestamptz <= now() + interval '2 hours' then
    perform public.event_note_adults(p_comp, p_team, v_kind, (v_next ->> 'run')::int,
      jsonb_build_object('table', (v_next ->> 'arena')::int, 'run', (v_next ->> 'run')::int,
        'at', v_next -> 'planned'));
  end if;
end
$$;

/**
 * The notify job (service role, every five minutes): on deck and next for every team of an event
 * that is on (so a team first in the queue is told without a score), and the day-before notices
 * from 16:00 South African time on the day before a team's first run. Returns how many notes
 * were written for the day before.
 */
create function public.event_slot_queue_notes(p_now timestamptz default now()) returns int
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r record;
  n int := 0;
  v_local timestamp := p_now at time zone 'Africa/Johannesburg';
begin
  for r in
    select distinct s.competition_id, s.team_id
      from public.competition_schedule s
     where s.kind = 'run' and s.team_id is not null
       and s.starts_at between p_now - interval '12 hours' and p_now + interval '36 hours'
  loop
    begin
      perform public.event_remind_team(r.competition_id, r.team_id);
    exception when others then
      null;
    end;
  end loop;
  if v_local::time < time '16:00' then
    return 0;
  end if;
  for r in
    select f.competition_id, f.team_id, f.arena, f.starts_at, c.arrive_minutes,
           c.inspection_minutes
      from (select distinct on (s.competition_id, s.team_id) s.competition_id, s.team_id,
                   s.arena, s.starts_at
              from public.competition_schedule s
             where s.kind = 'run' and s.team_id is not null
             order by s.competition_id, s.team_id, s.starts_at, s.arena, s.slot) f
      join public.competitions c on c.id = f.competition_id
     where c.status = 'open'
       and (f.starts_at at time zone 'Africa/Johannesburg')::date = v_local::date + 1
       and public.event_module_on(c.id, 'event_my_event')
  loop
    n := n + public.event_note_adults(r.competition_id, r.team_id, 'day_before', 0,
      jsonb_build_object('table', r.arena, 'at', r.starts_at,
        'arrive', r.arrive_minutes, 'inspect', r.inspection_minutes));
  end loop;
  return n;
end
$$;

/** The signed-in adult's event notices: whether they (or their email) are off, and how many. */
create function public.my_event_slot_notices() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when public.current_adult() is null then null else jsonb_build_object(
    'off', exists (select 1 from public.event_slot_notices_off o
                    where o.user_id = public.current_adult()),
    'email', not exists (select 1 from public.event_slot_email_off o
                          where o.user_id = public.current_adult()),
    'count', (select count(*)::int from public.parent_messages m
               where m.user_id = public.current_adult() and m.kind::text = 'event_slot'),
    'teams', exists (select 1 from public.competition_teams t
                       join public.class_staff s on s.class_id = t.class_id
                       join public.competitions c on c.id = t.competition_id
                      where s.user_id = public.current_adult() and c.status = 'open')
             or exists (select 1 from public.competition_team_members m
                          join public.learner_guardians g on g.learner_id = m.learner_id
                          join public.competitions c on c.id = m.competition_id
                         where g.user_id = public.current_adult() and c.status = 'open')) end
$$;

/** Turns the signed-in adult's event notices on or off, and their email (null leaves it). */
create function public.set_event_slot_notices(p_on boolean, p_email boolean default null)
returns void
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
  end if;
  if p_email is true then
    delete from public.event_slot_email_off o where o.user_id = v_user;
  elsif p_email is false then
    insert into public.event_slot_email_off (user_id) values (v_user) on conflict do nothing;
  end if;
end
$$;

/**
 * The notify job (service role): event notices to email, while fresh (on deck and next for 30
 * minutes, the day before for 18 hours), to the account's own email, unless the adult turned
 * notices or their email off. At most p_limit, oldest first. An older one is never emailed: the
 * inbox keeps it.
 */
create function public.event_slot_mail_due(p_limit int default 25)
returns table (id uuid, email text, body text, nickname text, language text)
language sql stable security definer
set search_path = ''
as $$
  select m.id, u.email::text, m.body, l.nickname, m.language
    from public.parent_messages m
    join auth.users u on u.id = m.user_id
    left join public.learners l on l.id = m.learner_id
   where m.kind::text = 'event_slot'
     and u.email is not null
     and m.created_at > now() - case when m.body like '%"day_before"%' then interval '18 hours'
                                     else interval '30 minutes' end
     and not exists (select 1 from public.event_slot_mailed x where x.message_id = m.id)
     and not exists (select 1 from public.event_slot_notices_off o where o.user_id = m.user_id)
     and not exists (select 1 from public.event_slot_email_off o where o.user_id = m.user_id)
   order by m.created_at, m.id
   limit greatest(1, least(coalesce(p_limit, 25), 100))
$$;

/** Marks one notice emailed. */
create function public.event_slot_mail_sent(p_id uuid) returns void
language sql volatile security definer
set search_path = ''
as $$
  insert into public.event_slot_mailed (message_id) values (p_id) on conflict do nothing
$$;

/**
 * The parent's next chosen channel after those already tried, or null (the inbox keeps it). A
 * live reminder goes only by WhatsApp, and only when the parent switched live reminders on (0242);
 * a followed team's note (EV-FO-b2) and an event slot notice (EV-ME-c1) stay in the inbox.
 */
create or replace function public.next_parent_channel(p_message uuid)
returns public.parent_channel
language sql stable security definer
set search_path = ''
as $$
  select c from public.parent_messages m
    join public.parent_settings s on s.user_id = m.user_id
    cross join lateral unnest(s.channels) with ordinality as o(c, n)
   where m.id = p_message and o.c <> 'inbox'
     and m.kind::text not in ('event_team', 'event_slot')
     and (m.kind::text <> 'live' or (s.live_reminders and o.c = 'whatsapp'))
     and not exists (select 1 from public.parent_deliveries d
                      where d.message_id = p_message and d.channel = o.c)
   order by o.n
   limit 1
$$;

revoke all on function public.event_day_before_times(uuid),
  public.set_event_day_before_times(uuid, int, int), public.event_team_adults(uuid),
  public.event_note_adults(uuid, uuid, text, int, jsonb), public.event_remind_team(uuid, uuid),
  public.event_slot_queue_notes(timestamptz), public.my_event_slot_notices(),
  public.set_event_slot_notices(boolean, boolean), public.event_slot_mail_due(int),
  public.event_slot_mail_sent(uuid)
  from public, anon, authenticated;
grant execute on function public.event_day_before_times(uuid),
  public.set_event_day_before_times(uuid, int, int), public.my_event_slot_notices(),
  public.set_event_slot_notices(boolean, boolean)
  to authenticated;
grant execute on function public.event_slot_queue_notes(timestamptz),
  public.event_slot_mail_due(int), public.event_slot_mail_sent(uuid)
  to service_role;
