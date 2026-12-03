-- Competitions CPT-2 (docs/specs/competitions.md CP-4 to CP-6, §6): simulator entries.
--
-- A learner (or, in an adults or teachers bracket, an adult) enters a program from the editor.
-- The phone keeps the entry with the time it was saved and sends it when it can (offline
-- entries count if they were saved inside the window, CP-4). The competition service
-- (apps/compete, the only place a score is written) asks start_competition_entry as the
-- entrant: that checks who may enter, the window on the server's clock, and the attempts left,
-- and gives a ticket for five minutes. The service then replays the run in the simulator engine
-- (packages/sim) and records the score with the ticket as the service role (CP-5). So no score
-- comes from the phone.
--
-- Maze numbers (CP-6): every simulator competition gets a maze number when it is made; a maze
-- course in the competition is built with it. Nobody but its organisers sees it before the
-- competition opens.
--
-- Entries hold the learner's id, the program they entered and its run: no names. They go when
-- the learner or the competition is deleted.

alter table public.competitions
  add column max_attempts smallint not null default 5 check (max_attempts between 1 and 20),
  add column maze_number int not null default (1 + floor(random() * 999999))::int
    check (maze_number between 1 and 999999),
  add column maze_size smallint not null default 4 check (maze_size between 3 and 6);

create table public.competition_entries (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  learner_id uuid references public.learners (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  -- The course entered: the competition's world, or one of its season's courses.
  world_id text not null check (world_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  saved_at timestamptz not null,
  received_at timestamptz not null default now(),
  program_hash text not null check (program_hash ~ '^[0-9a-z]{1,32}$'),
  program text not null check (char_length(program) between 1 and 65536),
  status text not null check (status in ('done', 'failed', 'running')),
  time_ms int not null check (time_ms between 0 and 600000),
  score int,
  bumps int not null default 0 check (bumps >= 0),
  distance numeric(8, 2) not null default 0,
  report jsonb not null,
  constraint competition_entries_one check (num_nonnulls(learner_id, user_id) = 1)
);
create index competition_entries_competition on public.competition_entries (competition_id);
create index competition_entries_learner on public.competition_entries (learner_id);
create index competition_entries_user on public.competition_entries (user_id);

-- Five-minute tickets between start_competition_entry and record_competition_entry.
create table public.competition_tickets (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  learner_id uuid references public.learners (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  saved_at timestamptz not null,
  expires_at timestamptz not null default now() + interval '5 minutes'
);

alter table public.competition_entries enable row level security;
alter table public.competition_tickets enable row level security;
revoke all on public.competition_entries, public.competition_tickets
  from public, anon, authenticated;

/** Offline entries are sent this long after the window closes at most. */
create function public.competition_grace() returns interval
language sql immutable
as $$ select interval '7 days' $$;

/** May the signed-in learner or adult enter this competition (CP-4)? */
create function public.can_enter_competition(p_id uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_home boolean;
  v_group boolean;
begin
  select * into c from public.competitions where id = p_id;
  if not found or c.status <> 'open' or c.hidden_at is not null or c.needs_check
     or c.format not in ('sim_challenge', 'season_run', 'maze_day') then
    return false;
  end if;
  if v_learner is null and v_adult is null then return false; end if;
  -- Adults enter only in an adults or teachers bracket.
  if v_learner is null and not (c.brackets && array['adults', 'teachers']) then return false; end if;
  v_home := case when c.class_id is not null then public.in_class(c.class_id)
                 else public.in_organisation(c.organisation_id) end;
  v_group := exists (
    select 1 from public.competition_groups g
     where g.competition_id = p_id
       and (case when g.class_id is not null then public.in_class(g.class_id)
                 else public.in_organisation(g.organisation_id) end));
  return case c.entry
    when 'open' then public.can_see_competition(p_id)
    when 'invited' then v_home or v_group
    else v_home
  end;
end
$$;

/** Entries already made by the signed-in learner or adult. */
create function public.competition_attempts(p_id uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int from public.competition_entries e
   where e.competition_id = p_id
     and (e.learner_id = public.current_learner()
          or (public.current_learner() is null and e.user_id = public.current_adult()))
$$;

/**
 * The simulator competitions the caller may enter now or soon, for the editor (kept on the phone
 * for offline entries). The maze number shows only once the competition has opened.
 */
create function public.competitions_to_enter()
returns table (
  id uuid, name text, format public.competition_format, world_id text, opens_at timestamptz,
  closes_at timestamptz, max_attempts smallint, attempts int, maze_number int, maze_size smallint
)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.name, c.format, c.world_id, c.opens_at, c.closes_at, c.max_attempts,
         public.competition_attempts(c.id),
         case when now() >= c.opens_at then c.maze_number end, c.maze_size
    from public.competitions c
   where c.status = 'open' and c.closes_at > now() and c.opens_at < now() + interval '14 days'
     and public.can_enter_competition(c.id)
   order by c.closes_at
   limit 50
$$;

/**
 * Starts an entry (CP-4, CP-5): checks the window on the server's clock (an entry saved offline
 * counts if it was saved inside the window and arrives within 7 days of the close) and the
 * attempts left, and returns a five-minute ticket for the competition service with what it needs
 * to replay the run.
 */
create function public.start_competition_entry(p_id uuid, p_saved_at timestamptz)
returns table (ticket uuid, format public.competition_format, world_id text, maze_number int,
  maze_size smallint)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c public.competitions;
  v_ticket uuid;
begin
  if not public.can_enter_competition(p_id) then
    raise exception 'you can''t enter this competition' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  if p_saved_at is null or p_saved_at < c.opens_at or p_saved_at > c.closes_at then
    raise exception 'this entry was saved outside the competition''s dates' using errcode = '22023';
  end if;
  if p_saved_at > now() + interval '2 minutes' then
    raise exception 'this entry''s time is in the future: check the phone''s clock' using errcode = '22023';
  end if;
  if now() > c.closes_at + public.competition_grace() then
    raise exception 'this competition closed more than 7 days ago' using errcode = '22023';
  end if;
  if public.competition_attempts(p_id) >= c.max_attempts then
    raise exception 'no attempts left' using errcode = '22023';
  end if;
  delete from public.competition_tickets where expires_at < now();
  insert into public.competition_tickets (competition_id, learner_id, user_id, saved_at)
  values (p_id, public.current_learner(),
          case when public.current_learner() is null then public.current_adult() end, p_saved_at)
  returning id into v_ticket;
  return query select v_ticket, c.format, c.world_id, c.maze_number, c.maze_size;
end
$$;

/**
 * Records a replayed run (the competition service only). Uses up the ticket, checks the attempts
 * again under a lock, and returns the entrant's attempts and best entry so far.
 */
create function public.record_competition_entry(
  p_ticket uuid, p_world text, p_program_hash text, p_program text, p_status text,
  p_time_ms int, p_score int, p_bumps int, p_distance numeric, p_report jsonb
) returns table (entry uuid, attempts int, best uuid)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  k public.competition_tickets;
  v_max smallint;
  v_used int;
  v_entry uuid;
  v_best uuid;
begin
  delete from public.competition_tickets t where t.id = p_ticket and t.expires_at >= now()
  returning * into k;
  if not found then
    raise exception 'this entry''s ticket has run out: send it again' using errcode = '22023';
  end if;
  select c.max_attempts into v_max from public.competitions c where c.id = k.competition_id
     for update;
  select count(*)::int into v_used from public.competition_entries e
   where e.competition_id = k.competition_id
     and e.learner_id is not distinct from k.learner_id
     and e.user_id is not distinct from k.user_id;
  if v_used >= v_max then
    raise exception 'no attempts left' using errcode = '22023';
  end if;
  insert into public.competition_entries
    (competition_id, learner_id, user_id, world_id, saved_at, program_hash, program, status,
     time_ms, score, bumps, distance, report)
  values
    (k.competition_id, k.learner_id, k.user_id, p_world, k.saved_at, p_program_hash, p_program,
     p_status, p_time_ms, p_score, coalesce(p_bumps, 0), coalesce(p_distance, 0), p_report)
  returning id into v_entry;
  select e.id into v_best from public.competition_entries e
   where e.competition_id = k.competition_id
     and e.learner_id is not distinct from k.learner_id
     and e.user_id is not distinct from k.user_id
   order by (e.status = 'done') desc, e.score desc nulls last, e.time_ms, e.saved_at
   limit 1;
  return query select v_entry, v_used + 1, v_best;
end
$$;

/**
 * The caller's entries in one competition, best first (CP-5: the best entry counts). Scores
 * only: the program stays with the competition.
 */
create function public.my_competition_entries(p_id uuid)
returns table (id uuid, world_id text, saved_at timestamptz, received_at timestamptz,
  status text, time_ms int, score int, best boolean)
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select e.*, row_number() over (
             order by (e.status = 'done') desc, e.score desc nulls last, e.time_ms, e.saved_at
           ) as place
      from public.competition_entries e
     where e.competition_id = p_id
       and (e.learner_id = public.current_learner()
            or (public.current_learner() is null and e.user_id = public.current_adult()))
  )
  select m.id, m.world_id, m.saved_at, m.received_at, m.status, m.time_ms, m.score, m.place = 1
    from mine m
   order by m.place
$$;

/** How many have entered and how many entries (organisers; the leaderboard comes in CPT-3). */
create function public.competition_entry_counts(p_id uuid)
returns table (entrants int, entries int, offline int)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not (public.organises_competition(p_id) or public.has_role('competition_manager')) then
    raise exception 'only its organisers can see this' using errcode = '42501';
  end if;
  return query
    select count(distinct coalesce(e.learner_id, e.user_id))::int, count(*)::int,
           count(*) filter (where e.received_at - e.saved_at > interval '5 minutes')::int
      from public.competition_entries e
     where e.competition_id = p_id;
end
$$;

/** An organiser sets how many entries each entrant may make, while the competition is a draft. */
create function public.set_competition_attempts(p_id uuid, p_max int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.organises_competition(p_id) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  if p_max is null or p_max not between 1 and 20 then
    raise exception 'between 1 and 20 attempts' using errcode = '22023';
  end if;
  update public.competitions set max_attempts = p_max where id = p_id and status = 'draft';
  if not found then
    raise exception 'only a draft can be changed' using errcode = '22023';
  end if;
end
$$;

-- my_competitions gains the attempts and maze number (organisers see the maze number early).
drop function public.my_competitions();
create function public.my_competitions()
returns table (
  id uuid, organisation_id uuid, class_id uuid, name text, description text,
  format public.competition_format, world_id text, brackets text[], opens_at timestamptz,
  closes_at timestamptz, team_min smallint, team_max smallint, entry text,
  visibility public.competition_visibility, invite_code text, status text,
  needs_check boolean, hidden_reason text, max_attempts smallint, maze_number int
)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.organisation_id, c.class_id, c.name, c.description, c.format, c.world_id,
         c.brackets, c.opens_at, c.closes_at, c.team_min, c.team_max, c.entry, c.visibility,
         c.invite_code, c.status, c.needs_check, c.hidden_reason, c.max_attempts, c.maze_number
    from public.competitions c
   where public.organises_competition(c.id)
   order by c.created_at desc
$$;

revoke all on function public.competition_grace(), public.can_enter_competition(uuid),
  public.competition_attempts(uuid), public.competitions_to_enter(),
  public.start_competition_entry(uuid, timestamptz),
  public.record_competition_entry(uuid, text, text, text, text, int, int, int, numeric, jsonb),
  public.my_competition_entries(uuid), public.competition_entry_counts(uuid),
  public.set_competition_attempts(uuid, int), public.my_competitions()
  from public, anon;
revoke all on function
  public.record_competition_entry(uuid, text, text, text, text, int, int, int, numeric, jsonb)
  from authenticated;
grant execute on function
  public.record_competition_entry(uuid, text, text, text, text, int, int, int, numeric, jsonb)
  to service_role;
grant execute on function public.competitions_to_enter(),
  public.start_competition_entry(uuid, timestamptz), public.my_competition_entries(uuid),
  public.competition_entry_counts(uuid), public.set_competition_attempts(uuid, int),
  public.my_competitions()
  to authenticated;
