-- Competitions CPT-4b (docs/specs/competitions.md §4.3a, CP-14 to CP-19): event day at a
-- real-robot event, on phones only.
--
-- An organiser turns on event day for a real-robot competition. Then:
--   * check-in (CP-14): the organiser or a judge checks teams in (from the team's printed QR card
--     or the list), marks late or absent teams, and adds walk-in teams if the competition allows
--     them (a name only: walk-ins have no members, so no certificates);
--   * inspection (CP-15): a checklist per robot (size, battery only 3 to 6 V, no mains, no coin
--     cells, safe edges, the team's own work): passed, fix and come back, or failed with a reason;
--     a team's runs are refused until its robot has passed;
--   * the run schedule (CP-16): built from the checked-in teams across the tables, with the
--     organiser's cycle time and breaks; slots can be swapped; printable;
--   * on deck and the big screen (CP-17, CP-18): the schedule's names for anyone who may see the
--     leaderboard (team names; a team name waiting for a moderator shows as null).
-- No internet at the venue (CP-19): judge phones already work offline (CPT-4); the event page
-- and the big screen keep the last state they saw.

alter table public.competitions
  add column event_day boolean not null default false,
  add column walk_ins boolean not null default false,
  add column tables smallint not null default 1 check (tables between 1 and 20),
  add column cycle_seconds int not null default 300 check (cycle_seconds between 60 and 3600);

alter table public.competition_teams
  alter column class_id drop not null,
  add column walk_in boolean not null default false,
  add column checked_in text check (checked_in in ('here', 'late', 'absent')),
  add column checked_in_at timestamptz,
  add column inspection text check (inspection in ('passed', 'fix', 'failed')),
  add column inspection_checks jsonb,
  add column inspection_reason text check (char_length(inspection_reason) between 3 and 300),
  add column inspected_at timestamptz,
  add column inspected_by uuid references auth.users (id) on delete set null,
  add constraint competition_teams_class check (walk_in or class_id is not null),
  add constraint competition_teams_failed check (inspection <> 'failed' or inspection_reason is not null);

create table public.competition_schedule (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  arena smallint not null check (arena between 1 and 20),
  slot smallint not null check (slot between 1 and 2000),
  starts_at timestamptz not null,
  kind text not null check (kind in ('run', 'break')),
  team_id uuid references public.competition_teams (id) on delete set null,
  run smallint check (run between 1 and 10),
  primary key (competition_id, arena, slot)
);
alter table public.competition_schedule enable row level security;
revoke all on public.competition_schedule from public, anon, authenticated;

/** The inspection checklist (CP-15): every item must be ticked for a robot to pass. */
create function public.inspection_items() returns text[]
language sql immutable
set search_path = ''
as $$ select array['size', 'battery', 'no_mains', 'no_coin_cells', 'safe_edges', 'own_work'] $$;

/** May the signed-in adult run this competition's event day (an organiser or a judge)? */
create function public.runs_event_day(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.competitions c
     where c.id = p_id and c.event_day and c.status = 'open'
       and (public.confirms_results(p_id) or public.can_judge(p_id))
  )
$$;

/**
 * The organiser turns event day on or off and sets walk-ins, tables and the cycle time (null
 * keeps what was set).
 */
create function public.set_event_day(p_id uuid, p_on boolean, p_walk_ins boolean,
  p_tables int, p_cycle_seconds int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser sets up event day' using errcode = '42501';
  end if;
  update public.competitions
       set event_day = p_on, walk_ins = coalesce(p_walk_ins, walk_ins),
         tables = coalesce(p_tables, tables), cycle_seconds = coalesce(p_cycle_seconds, cycle_seconds)
   where id = p_id and format in ('robot_timed', 'robot_showcase');
  if not found then
    raise exception 'event day is for real-robot events' using errcode = '22023';
  end if;
  perform public.write_audit('competitions.event_day', 'competition:' || p_id, null,
    jsonb_build_object('on', p_on, 'walk_ins', p_walk_ins, 'tables', p_tables,
      'cycle_seconds', p_cycle_seconds), null);
end
$$;

/** Checks a team in (here or late), or marks it absent (CP-14). */
create function public.check_in_team(p_team uuid, p_status text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_comp uuid;
begin
  select competition_id into v_comp from public.competition_teams where id = p_team;
  if v_comp is null or not public.runs_event_day(v_comp) then
    raise exception 'only the event''s organisers and judges check teams in' using errcode = '42501';
  end if;
  update public.competition_teams
     set checked_in = p_status, checked_in_at = case when p_status is null then null else now() end
   where id = p_team;
end
$$;

/** Adds a walk-in team on the day (a name only), if the competition allows walk-ins. */
create function public.add_walk_in_team(p_id uuid, p_name text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.runs_event_day(p_id)
     or not exists (select 1 from public.competitions where id = p_id and walk_ins) then
    raise exception 'this event doesn''t take walk-in teams' using errcode = '42501';
  end if;
  begin
    insert into public.competition_teams
      (competition_id, class_id, name, needs_check, created_by, walk_in, checked_in, checked_in_at)
    values (p_id, null, btrim(p_name), public.words_flagged(p_name), public.current_adult(), true,
      'here', now())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'a team with this name is already in the competition' using errcode = '22023';
  end;
  return v_id;
end
$$;

/** Records a robot's inspection (CP-15): passed (every item ticked), fix, or failed with a reason. */
create function public.inspect_robot(p_team uuid, p_result text, p_checks jsonb, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  v_missing int;
begin
  select competition_id into v_comp from public.competition_teams where id = p_team;
  if v_comp is null or not public.runs_event_day(v_comp) then
    raise exception 'only the event''s organisers and judges inspect robots' using errcode = '42501';
  end if;
  if p_result not in ('passed', 'fix', 'failed') then
    raise exception 'passed, fix or failed' using errcode = '22023';
  end if;
  select count(*) into v_missing from unnest(public.inspection_items()) i
   where coalesce((p_checks ->> i)::boolean, false) is not true;
  if p_result = 'passed' and v_missing > 0 then
    raise exception 'tick every item for the robot to pass' using errcode = '22023';
  end if;
  if p_result <> 'passed' and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'say what to fix' using errcode = '22023';
  end if;
  update public.competition_teams
     set inspection = p_result,
         inspection_checks = (select jsonb_object_agg(i, coalesce((p_checks ->> i)::boolean, false))
                                from unnest(public.inspection_items()) i),
         inspection_reason = case when p_result = 'passed' then null else btrim(p_reason) end,
         inspected_at = now(), inspected_by = public.current_adult()
   where id = p_team;
end
$$;

/**
 * Builds the run schedule (CP-16) from the teams checked in (or every team, if none is yet):
 * each team's runs in rounds, spread across the tables, one cycle per slot, with a break of
 * p_break_slots after every p_break_every slots on a table (0: no breaks). Replaces the old one.
 */
create function public.build_competition_schedule(p_id uuid, p_start timestamptz, p_runs int,
  p_break_every int, p_break_slots int) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_teams uuid[];
  v_slot int[];
  v_since int[];
  v_arena int;
  v_i int := 0;
  r int;
  tm uuid;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser builds the schedule' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  if not c.event_day then
    raise exception 'turn on event day first' using errcode = '22023';
  end if;
  if p_runs not between 1 and 10 or p_break_every not between 0 and 100
     or p_break_slots not between 0 and 12 then
    raise exception 'runs 1 to 10; breaks every 0 to 100 slots, 0 to 12 slots long'
      using errcode = '22023';
  end if;
  select array_agg(t.id order by t.checked_in_at nulls last, lower(t.name)) into v_teams
    from public.competition_teams t
   where t.competition_id = p_id and coalesce(t.checked_in, '') <> 'absent'
     and (t.checked_in is not null
          or not exists (select 1 from public.competition_teams x
                          where x.competition_id = p_id and x.checked_in is not null))
     and coalesce(t.inspection, '') <> 'failed';
  delete from public.competition_schedule where competition_id = p_id;
  if v_teams is null then return 0; end if;
  v_slot := array_fill(0, array[c.tables]);
  v_since := array_fill(0, array[c.tables]);
  for r in 1..p_runs loop
    foreach tm in array v_teams loop
      v_arena := 1 + (v_i % c.tables);
      if p_break_every > 0 and p_break_slots > 0 and v_since[v_arena] = p_break_every then
        for b in 1..p_break_slots loop
          v_slot[v_arena] := v_slot[v_arena] + 1;
          insert into public.competition_schedule (competition_id, arena, slot, starts_at, kind)
          values (p_id, v_arena, v_slot[v_arena],
            p_start + make_interval(secs => (v_slot[v_arena] - 1) * c.cycle_seconds), 'break');
        end loop;
        v_since[v_arena] := 0;
      end if;
      v_slot[v_arena] := v_slot[v_arena] + 1;
      v_since[v_arena] := v_since[v_arena] + 1;
      insert into public.competition_schedule
        (competition_id, arena, slot, starts_at, kind, team_id, run)
      values (p_id, v_arena, v_slot[v_arena],
        p_start + make_interval(secs => (v_slot[v_arena] - 1) * c.cycle_seconds), 'run', tm, r);
      v_i := v_i + 1;
    end loop;
  end loop;
  perform public.write_audit('competitions.schedule_built', 'competition:' || p_id, null,
    jsonb_build_object('slots', v_i, 'tables', c.tables), null);
  return v_i;
end
$$;

/** Swaps what two slots hold (a team's run or a break); their times stay (the organiser's drag). */
create function public.swap_schedule_slots(p_id uuid, p_arena int, p_slot int, p_to_arena int,
  p_to_slot int) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.competition_schedule;
  b public.competition_schedule;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser changes the schedule' using errcode = '42501';
  end if;
  select * into a from public.competition_schedule
   where competition_id = p_id and arena = p_arena and slot = p_slot;
  select * into b from public.competition_schedule
   where competition_id = p_id and arena = p_to_arena and slot = p_to_slot;
  if a.competition_id is null or b.competition_id is null then
    raise exception 'no such slot' using errcode = 'P0002';
  end if;
  update public.competition_schedule set kind = b.kind, team_id = b.team_id, run = b.run
   where competition_id = p_id and arena = p_arena and slot = p_slot;
  update public.competition_schedule set kind = a.kind, team_id = a.team_id, run = a.run
   where competition_id = p_id and arena = p_to_arena and slot = p_to_slot;
end
$$;

/** Everything the event page needs (organisers and judges): teams, check-in, inspection, schedule. */
create function public.competition_event_day(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.runs_event_day(p_id) then
    raise exception 'only the event''s organisers and judges see event day' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'id', c.id, 'name', c.name, 'format', c.format, 'walk_ins', c.walk_ins,
      'tables', c.tables, 'cycle_seconds', c.cycle_seconds,
      'organiser', public.confirms_results(p_id),
      'items', to_jsonb(public.inspection_items()),
      'teams', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', t.id, 'name', t.name, 'class', k.name, 'walk_in', t.walk_in,
                 'members', coalesce((select jsonb_agg(l.nickname order by l.nickname)
                               from public.competition_team_members m
                               join public.learners l on l.id = m.learner_id
                              where m.team_id = t.id), '[]'::jsonb),
                 'checked_in', t.checked_in, 'inspection', t.inspection,
                 'checks', t.inspection_checks, 'reason', t.inspection_reason)
               order by lower(t.name))
          from public.competition_teams t
          left join public.classes k on k.id = t.class_id
         where t.competition_id = p_id), '[]'::jsonb),
      'schedule', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'arena', s.arena, 'slot', s.slot, 'starts_at', s.starts_at, 'kind', s.kind,
                 'team', s.team_id, 'run', s.run)
               order by s.arena, s.slot)
          from public.competition_schedule s where s.competition_id = p_id), '[]'::jsonb))
      from public.competitions c where c.id = p_id
  );
end
$$;

/**
 * The schedule for on deck and the big screen (CP-17, CP-18), for anyone who may see the
 * leaderboard: team names only (a name waiting for a moderator is null).
 */
create function public.competition_display(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_see_leaderboard(p_id) then
    raise exception 'this leaderboard isn''t shown to you' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'name', c.name, 'format', c.format, 'tables', c.tables, 'cycle_seconds', c.cycle_seconds,
      'confirmed', c.results_confirmed_at is not null,
      'slots', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'arena', s.arena, 'slot', s.slot, 'starts_at', s.starts_at, 'kind', s.kind,
                 'run', s.run, 'team', case when t.needs_check then null else t.name end)
               order by s.starts_at, s.arena)
          from public.competition_schedule s
          left join public.competition_teams t on t.id = s.team_id
         where s.competition_id = p_id), '[]'::jsonb))
      from public.competitions c where c.id = p_id and c.event_day
  );
end
$$;

-- Judges see walk-in teams and each robot's inspection; organisers see whether event day is on.
drop function public.judge_competition(uuid);
create function public.judge_competition(p_id uuid)
returns table (id uuid, name text, format public.competition_format, opens_at timestamptz,
  closes_at timestamptz, two_judges boolean, head boolean, teams jsonb, event_day boolean)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.can_judge(p_id) then
    raise exception 'you don''t judge this competition' using errcode = '42501';
  end if;
  return query
    select c.id, c.name, c.format, c.opens_at, c.closes_at, c.two_judges,
           public.is_head_judge(p_id),
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', t.id, 'name', t.name, 'class', k.name,
                      'members', (select jsonb_agg(l.nickname order by l.nickname)
                                    from public.competition_team_members m
                                    join public.learners l on l.id = m.learner_id
                                   where m.team_id = t.id),
                      'inspection', case when c.event_day then coalesce(t.inspection, 'none') end)
                    order by t.name)
               from public.competition_teams t
               left join public.classes k on k.id = t.class_id
              where t.competition_id = p_id
                and (not c.event_day or coalesce(t.inspection, '') <> 'failed')), '[]'::jsonb),
           c.event_day
      from public.competitions c
     where c.id = p_id;
end
$$;

-- A team's runs count only once its robot has passed inspection, on event day (CP-15).
create function public.inspected_before_run() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.competitions c
               join public.competition_teams t on t.competition_id = c.id
              where t.id = new.team_id and c.event_day
                and coalesce(t.inspection, '') <> 'passed') then
    raise exception 'this team''s robot hasn''t passed inspection' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger competition_scores_inspected before insert on public.competition_scores
  for each row execute function public.inspected_before_run();

revoke all on function public.inspection_items(), public.runs_event_day(uuid),
  public.set_event_day(uuid, boolean, boolean, int, int), public.check_in_team(uuid, text),
  public.add_walk_in_team(uuid, text), public.inspect_robot(uuid, text, jsonb, text),
  public.build_competition_schedule(uuid, timestamptz, int, int, int),
  public.swap_schedule_slots(uuid, int, int, int, int), public.competition_event_day(uuid),
  public.competition_display(uuid), public.inspected_before_run(),
  public.judge_competition(uuid)
  from public, anon, authenticated;
grant execute on function public.set_event_day(uuid, boolean, boolean, int, int),
  public.check_in_team(uuid, text), public.add_walk_in_team(uuid, text),
  public.inspect_robot(uuid, text, jsonb, text),
  public.build_competition_schedule(uuid, timestamptz, int, int, int),
  public.swap_schedule_slots(uuid, int, int, int, int), public.competition_event_day(uuid),
  public.judge_competition(uuid)
  to authenticated;
grant execute on function public.competition_display(uuid) to anon, authenticated;
