-- Event builder EV-FO, second part, second step (EV-FO-b2; docs/specs/event-builder.md EV-71).
--
-- Follow a team: a signed-in adult who may see an event's leaderboard picks a team on the Follow
--   page and gets its news in their in-app inbox (parent_messages, kind 'event_team'):
--     run           its next run on a table is about to start (within event_team_note_lead()),
--     result        a run of its was scored (the head judge's score, else the latest, as the big
--                   screen shows it; it may still change until results are confirmed),
--     match         its next match is set (both teams known, not yet played),
--     match_result  a match of its was played (won, lost, a draw or a bye, and the score),
--     confirmed     the event's results are confirmed.
--   Only news after the follow began is sent, each once. The notify service runs
--   event_team_queue_notes() every five minutes.
-- Nicknames only: a team's name, or, while its name waits for a moderator, null with its school,
--   which the inbox writes as "Learner from <school>" (as the leaderboard does). Never a learner's
--   name, never a member list.
-- The in-app inbox only: these notes are never sent by WhatsApp, SMS or email (next_parent_channel
--   leaves them out); learners don't follow teams (My event, EV-ME, is theirs).
-- Threat notes:
--   * Following needs what the leaderboard needs (can_see_leaderboard) and the event_follow
--     module, checked by the database when the follow is made; the job checks the module and the
--     event's status again before each note. The notes hold only what the big screen shows.
--   * Who follows which team is personal data: only the follower reads it, at most ten teams per
--     event, and the job deletes follows 30 days after the event closes (their sent marks go with
--     them). The organiser never sees who follows; counts come with EV-FO-b3.

alter type public.parent_message_kind add value if not exists 'event_team';

create table public.event_team_follows (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  team_id uuid not null references public.competition_teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (team_id, user_id)
);
create index event_team_follows_by_user on public.event_team_follows (user_id, competition_id);
create index event_team_follows_by_event on public.event_team_follows (competition_id);
alter table public.event_team_follows enable row level security;
revoke all on public.event_team_follows from public, anon, authenticated;

-- Each note sent once per follow.
create table public.event_team_notes_sent (
  follow_id uuid not null references public.event_team_follows (id) on delete cascade,
  note text not null check (note in ('run', 'result', 'match', 'match_result', 'confirmed')),
  ref text not null default '',
  sent_at timestamptz not null default now(),
  primary key (follow_id, note, ref)
);
alter table public.event_team_notes_sent enable row level security;
revoke all on public.event_team_notes_sent from public, anon, authenticated;

/** At most this many teams per adult per event. */
create function public.event_team_follows_max() returns int
language sql immutable as $$ select 10 $$;

/** How long before a run's start its note goes (minutes). */
create function public.event_team_note_lead() returns int
language sql immutable as $$ select 15 $$;

/** A team as followers see it: its name, or null while the name waits, and its school. */
create function public.event_team_label(p_team uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', case when t.needs_check then null else t.name end,
    'school', left((select s.name from public.learner_school(
        (select m.learner_id from public.competition_team_members m
          where m.team_id = t.id limit 1)) s), 60))
    from public.competition_teams t where t.id = p_team
$$;

/**
 * The teams of an event a signed-in adult may follow, with whether they follow each. Null for a
 * learner, a signed-out visitor, an event whose leaderboard they may not see, or when following is
 * switched off.
 */
create function public.event_follow_teams(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_user uuid := public.current_adult();
begin
  if v_user is null or not public.can_see_leaderboard(p_comp)
     or not public.event_module_on(p_comp, 'event_follow') then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(public.event_team_label(t.id) || jsonb_build_object(
             'id', t.id,
             'following', exists (select 1 from public.event_team_follows f
                                   where f.team_id = t.id and f.user_id = v_user))
           order by t.needs_check, lower(t.name))
      from public.competition_teams t where t.competition_id = p_comp), '[]'::jsonb);
end
$$;

/** Follows a team of the event, or stops following it (signed-in adults). */
create function public.follow_event_team(p_comp uuid, p_team uuid, p_follow boolean)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
begin
  if not coalesce(p_follow, false) then
    delete from public.event_team_follows f where f.team_id = p_team and f.user_id = v_user;
    return;
  end if;
  if not public.can_see_leaderboard(p_comp) then
    raise exception 'this event''s teams aren''t shown to you' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_follow') then
    raise exception 'following is switched off for this event' using errcode = '42501';
  end if;
  if not exists (select 1 from public.competition_teams t
                  where t.id = p_team and t.competition_id = p_comp) then
    raise exception 'no such team in this event' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_team_follows f
              where f.team_id = p_team and f.user_id = v_user) then
    return;
  end if;
  if (select count(*) from public.event_team_follows f
       where f.competition_id = p_comp and f.user_id = v_user)
     >= public.event_team_follows_max() then
    raise exception 'you follow as many teams in this event as you may'
      using errcode = '22023';
  end if;
  insert into public.event_team_follows (competition_id, team_id, user_id)
  values (p_comp, p_team, v_user);
end
$$;

/** Whether the signed-in adult follows any team (the account page shows the inbox for them). */
create function public.my_event_team_follows() returns int
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int from public.event_team_follows f where f.user_id = public.current_adult()
$$;

/**
 * The job (service role, every five minutes): each follower's notes that are due, written to
 * their in-app inbox once each. Also deletes follows 30 days after their event closed. Returns
 * how many notes were written.
 */
create function public.event_team_queue_notes() returns int
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  n int;
begin
  delete from public.event_team_follows f
   using public.competitions c
   where c.id = f.competition_id and c.closes_at < now() - interval '30 days';

  with live as (
    select f.id as follow_id, f.user_id, f.team_id, f.competition_id, f.created_at,
           c.results_confirmed_at
      from public.event_team_follows f
      join public.competitions c on c.id = f.competition_id
     where c.status <> 'draft'
       and public.event_module_on(c.id, 'event_follow')
  ), cand as (
    -- A run about to start.
    select l.follow_id, l.user_id, l.team_id, l.competition_id, 'run'::text as note,
           s.arena || ':' || s.slot as ref,
           jsonb_build_object('run', s.run, 'table', s.arena, 'at', s.starts_at) as extra
      from live l
      join public.competition_schedule s
        on s.competition_id = l.competition_id and s.team_id = l.team_id and s.kind = 'run'
     where s.starts_at > now()
       and s.starts_at <= now() + make_interval(mins => public.event_team_note_lead())
    union all
    -- A run scored since the follow began, as the big screen shows it.
    select l.follow_id, l.user_id, l.team_id, l.competition_id, 'result', (r.s).run::text,
           jsonb_build_object('run', (r.s).run,
             'ms', case when (r.s).did_not_finish then null else (r.s).time_ms end,
             'penalties', (r.s).penalties, 'dnf', (r.s).did_not_finish,
             'points', public.screen_run(l.competition_id, r.s) -> 'points')
      from live l
      cross join lateral (
        select distinct on (x.run) x as s
          from public.competition_scores x
         where x.competition_id = l.competition_id and x.team_id = l.team_id
         order by x.run, x.head desc, x.received_at desc) r
     where (r.s).received_at > l.created_at
    union all
    -- The next match is set.
    select l.follow_id, l.user_id, l.team_id, l.competition_id, 'match', m.id::text,
           jsonb_build_object('round', m.round, 'stage', m.stage)
      from live l
      join public.competition_matches m
        on m.competition_id = l.competition_id and l.team_id in (m.team_a, m.team_b)
     where m.team_a is not null and m.team_b is not null and m.result is null
    union all
    -- A match played since the follow began.
    select l.follow_id, l.user_id, l.team_id, l.competition_id, 'match_result', m.id::text,
           jsonb_build_object('round', m.round, 'stage', m.stage,
             'outcome', case
               when m.result = 'bye' then 'bye'
               when m.result = 'draw' then 'draw'
               when (m.result = 'a') = (m.team_a = l.team_id) then 'won'
               else 'lost' end,
             'mine', case when m.team_a = l.team_id then m.score_a else m.score_b end,
             'theirs', case when m.team_a = l.team_id then m.score_b else m.score_a end)
      from live l
      join public.competition_matches m
        on m.competition_id = l.competition_id and l.team_id in (m.team_a, m.team_b)
     where m.result is not null and coalesce(m.received_at, m.scored_at) > l.created_at
    union all
    -- The results are confirmed.
    select l.follow_id, l.user_id, l.team_id, l.competition_id, 'confirmed', '',
           '{}'::jsonb
      from live l
     where l.results_confirmed_at is not null and l.results_confirmed_at > l.created_at
  ), sent as (
    insert into public.event_team_notes_sent (follow_id, note, ref)
    select distinct c.follow_id, c.note, c.ref from cand c
    on conflict do nothing
    returning follow_id, note, ref
  ), written as (
    insert into public.parent_messages (user_id, kind, body, language)
    select c.user_id, 'event_team'::text::public.parent_message_kind,
           (jsonb_build_object('c', c.competition_id, 'n', c.note)
              || public.event_team_label(c.team_id) || c.extra)::text,
           'en'
      from cand c join sent s using (follow_id, note, ref)
    returning 1
  )
  select count(*)::int into n from written;
  return n;
end
$$;

/**
 * The parent's next chosen channel after those already tried, or null (the inbox keeps it). A
 * live reminder goes only by WhatsApp, and only when the parent switched live reminders on (0242);
 * a followed team's note stays in the inbox (EV-FO-b2).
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
     and m.kind::text <> 'event_team'
     and (m.kind::text <> 'live' or (s.live_reminders and o.c = 'whatsapp'))
     and not exists (select 1 from public.parent_deliveries d
                      where d.message_id = p_message and d.channel = o.c)
   order by o.n
   limit 1
$$;

revoke all on function public.event_team_follows_max(), public.event_team_note_lead(),
  public.event_team_label(uuid), public.event_follow_teams(uuid),
  public.follow_event_team(uuid, uuid, boolean), public.my_event_team_follows(),
  public.event_team_queue_notes()
  from public, anon, authenticated;
grant execute on function public.event_follow_teams(uuid),
  public.follow_event_team(uuid, uuid, boolean), public.my_event_team_follows()
  to authenticated;
grant execute on function public.event_team_queue_notes() to service_role;
