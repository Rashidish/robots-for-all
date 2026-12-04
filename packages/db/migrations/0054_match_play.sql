-- Competitions CPT-4c (docs/specs/competitions.md §4.3b, CP-20 to CP-23): match play.
--
-- A match-play competition (format robot_match) pits teams head to head: round-robin groups,
-- then a knockout (single elimination, with an optional match for third place), or a knockout
-- only. Byes go to the top seeds automatically; knockout seeds come from the group tables (group
-- winners first) or, with no groups, from a drawn lot. A referee (one of the event's judges)
-- scores each match on a phone, offline if need be: the score, penalties, the result (win, draw in
-- groups only, or loss) and a disqualification with its reason. Group tables are ordered by the
-- competition's tie-breakers, in its own order, and then the drawn lot. Brackets and group tables
-- show to whoever may see the leaderboard, and to the event's judges. Places for certificates
-- (CPT-5) come from the knockout: the final's winner 1st, its loser 2nd, the third-place match's
-- winner 3rd (both semi-final losers 3rd when there is no such match).

alter table public.competitions
  add column match_groups smallint not null default 0 check (match_groups between 0 and 16),
  add column match_advance smallint not null default 2 check (match_advance between 1 and 8),
  add column match_third_place boolean not null default true,
  add column match_tiebreak text[] not null default array['points', 'difference', 'scored', 'penalties'],
  add column match_win_points smallint not null default 3 check (match_win_points between 1 and 10),
  add column match_draw_points smallint not null default 1 check (match_draw_points between 0 and 10),
  add constraint competitions_tiebreak check (
    match_tiebreak <@ array['points', 'difference', 'scored', 'penalties']
    and cardinality(match_tiebreak) between 1 and 4
  );

-- The drawn lot: the last tie-breaker, and the knockout's seeding when there are no groups.
alter table public.competition_teams add column match_lot int;

create table public.competition_matches (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  stage text not null check (stage in ('group', 'knockout', 'third')),
  group_no smallint check (group_no between 1 and 16),
  round smallint not null check (round between 1 and 30),
  position smallint not null check (position between 1 and 512),
  team_a uuid references public.competition_teams (id) on delete set null,
  team_b uuid references public.competition_teams (id) on delete set null,
  score_a smallint check (score_a between 0 and 999),
  score_b smallint check (score_b between 0 and 999),
  penalties_a smallint not null default 0 check (penalties_a between 0 and 50),
  penalties_b smallint not null default 0 check (penalties_b between 0 and 50),
  -- a or b won, a draw (groups only) or a bye (the other side is empty).
  result text check (result in ('a', 'b', 'draw', 'bye')),
  disqualified text check (disqualified in ('a', 'b')),
  dq_reason text check (char_length(dq_reason) between 3 and 300),
  referee_id uuid references auth.users (id) on delete set null,
  scored_at timestamptz,
  received_at timestamptz,
  constraint competition_matches_group check ((stage = 'group') = (group_no is not null)),
  constraint competition_matches_dq check (
    (disqualified is null) = (dq_reason is null)
    and (disqualified is null or result = case disqualified when 'a' then 'b' else 'a' end)
  ),
  unique (competition_id, stage, group_no, round, position)
);
create index competition_matches_comp on public.competition_matches (competition_id);
alter table public.competition_matches enable row level security;
revoke all on public.competition_matches from public, anon, authenticated;

/** Real-robot formats: teams of one or more, judges, event day (CPT-4, CPT-4b, CPT-4c). */
create function public.is_robot_format(p_format public.competition_format) returns boolean
language sql immutable
set search_path = ''
as $$ select p_format::text in ('robot_timed', 'robot_showcase', 'robot_match') $$;

-- Teams, the teams screen, judging and event day take match play too.
create or replace function public.save_competition_team(
  p_team uuid, p_competition uuid, p_class uuid, p_name text, p_members uuid[]
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_name text := btrim(coalesce(p_name, ''));
  v_team uuid := p_team;
  v_count int := coalesce(cardinality(p_members), 0);
  v_min int;
begin
  select * into c from public.competitions where id = p_competition;
  if not found or c.status <> 'open' or c.hidden_at is not null or now() > c.closes_at then
    raise exception 'teams can be made only while the competition is open' using errcode = '22023';
  end if;
  if not public.is_class_staff(p_class) then
    raise exception 'you don''t teach this class' using errcode = '42501';
  end if;
  if not public.class_may_enter(p_competition, p_class) then
    raise exception 'this class can''t enter this competition' using errcode = '42501';
  end if;
  -- Simulator formats: teams only when the size allows (one learner enters alone). Real-robot
  -- formats: every entrant is a team, of one learner or more, so judges can pick it.
  v_min := case when public.is_robot_format(c.format) then c.team_min
                else greatest(c.team_min, 2) end;
  if c.team_max < 2 and not public.is_robot_format(c.format) then
    raise exception 'this competition is for one learner at a time' using errcode = '22023';
  end if;
  if v_count < v_min or v_count > c.team_max then
    raise exception 'a team here has % to % learners', v_min, c.team_max using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_members) m
              where not exists (select 1 from public.class_learners l
                                 where l.class_id = p_class and l.learner_id = m)) then
    raise exception 'every member must be in the class' using errcode = '22023';
  end if;
  if char_length(v_name) not between 2 and 30 then
    raise exception 'a team name has 2 to 30 letters' using errcode = '22023';
  end if;
  if v_team is null then
    insert into public.competition_teams (competition_id, class_id, name, needs_check, created_by)
    values (p_competition, p_class, v_name, public.words_flagged(v_name), public.current_adult())
    returning id into v_team;
  else
    if exists (select 1 from public.competition_entries e where e.team_id = v_team) then
      raise exception 'this team has entered: its members can''t change' using errcode = '22023';
    end if;
    update public.competition_teams t
       set name = v_name, needs_check = t.needs_check or public.words_flagged(v_name)
     where t.id = v_team and t.competition_id = p_competition and t.class_id = p_class;
    if not found then
      raise exception 'no such team' using errcode = 'P0002';
    end if;
    delete from public.competition_team_members where team_id = v_team;
  end if;
  begin
    insert into public.competition_team_members (team_id, competition_id, learner_id)
    select v_team, p_competition, m from unnest(p_members) m;
  exception when unique_violation then
    raise exception 'a learner can be in only one team in a competition' using errcode = '22023';
  end;
  return v_team;
end
$$;

create or replace function public.team_competitions()
returns table (id uuid, name text, format public.competition_format, team_min smallint,
  team_max smallint, closes_at timestamptz, class_id uuid, class_name text)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.name, c.format, c.team_min, c.team_max, c.closes_at, k.id, k.name
    from public.competitions c
    cross join public.classes k
   where c.status = 'open' and c.hidden_at is null and not c.needs_check and c.closes_at > now()
     and ((c.team_max > 1 and c.format in ('sim_challenge', 'season_run', 'maze_day'))
          or public.is_robot_format(c.format))
     and public.is_class_staff(k.id)
     and public.class_may_enter(c.id, k.id)
     and public.can_see_competition(c.id)
   order by c.closes_at, k.name
   limit 100
$$;

create or replace function public.competitions_to_judge()
returns table (id uuid, name text, format public.competition_format, opens_at timestamptz,
  closes_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.name, c.format, c.opens_at, c.closes_at
    from public.competitions c
   where public.is_robot_format(c.format) and c.status = 'open'
     and c.closes_at + public.competition_grace() > now()
     and public.can_judge(c.id)
   order by c.opens_at
   limit 50
$$;

create or replace function public.set_event_day(p_id uuid, p_on boolean, p_walk_ins boolean,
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
   where id = p_id and public.is_robot_format(format);
  if not found then
    raise exception 'event day is for real-robot events' using errcode = '22023';
  end if;
  perform public.write_audit('competitions.event_day', 'competition:' || p_id, null,
    jsonb_build_object('on', p_on, 'walk_ins', p_walk_ins, 'tables', p_tables,
      'cycle_seconds', p_cycle_seconds), null);
end
$$;

-- --- Rules and draws (CP-20) --------------------------------------------------------------------

/** The organiser sets the match rules: groups (0: knockout only), how many go through, tie-breakers. */
create function public.set_match_rules(p_id uuid, p_groups int, p_advance int, p_third boolean,
  p_tiebreak text[], p_win int, p_draw int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser sets the match rules' using errcode = '42501';
  end if;
  if exists (select 1 from public.competition_matches
              where competition_id = p_id and result is not null and result <> 'bye') then
    raise exception 'matches have been played: the rules can''t change' using errcode = '22023';
  end if;
  -- New rules clear a draw nobody has played yet; the organiser draws again.
  delete from public.competition_matches where competition_id = p_id;
  update public.competition_teams set match_lot = null where competition_id = p_id;
  update public.competitions
     set match_groups = p_groups, match_advance = p_advance, match_third_place = p_third,
         match_tiebreak = p_tiebreak, match_win_points = p_win, match_draw_points = p_draw
   where id = p_id and format::text = 'robot_match';
  if not found then
    raise exception 'match rules are for match play' using errcode = '22023';
  end if;
  perform public.write_audit('competitions.match_rules', 'competition:' || p_id, null,
    jsonb_build_object('groups', p_groups, 'advance', p_advance, 'third', p_third,
      'tiebreak', p_tiebreak), null);
end
$$;

/** The teams that play: on event day, those checked in (not absent) whose robot hasn't failed. */
create function public.match_teams(p_id uuid) returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select t.id from public.competition_teams t
    join public.competitions c on c.id = t.competition_id
   where t.competition_id = p_id
     and (not c.event_day
          or (t.checked_in in ('here', 'late') and coalesce(t.inspection, '') <> 'failed'))
$$;

/** Puts a match's winner (and a semi-final's loser) into the next match. */
create function public.advance_match(p_match uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  m public.competition_matches;
  v_last int;
  v_win uuid;
  v_lose uuid;
begin
  select * into m from public.competition_matches where id = p_match;
  if m.stage <> 'knockout' or m.result is null then return; end if;
  v_win := case m.result when 'a' then m.team_a when 'b' then m.team_b
                         when 'bye' then coalesce(m.team_a, m.team_b) end;
  v_lose := case m.result when 'a' then m.team_b when 'b' then m.team_a end;
  if m.position % 2 = 1 then
    update public.competition_matches set team_a = v_win
     where competition_id = m.competition_id and stage = 'knockout' and round = m.round + 1
       and position = (m.position + 1) / 2;
  else
    update public.competition_matches set team_b = v_win
     where competition_id = m.competition_id and stage = 'knockout' and round = m.round + 1
       and position = (m.position + 1) / 2;
  end if;
  select max(round) into v_last from public.competition_matches
   where competition_id = m.competition_id and stage = 'knockout';
  if m.round = v_last - 1 then
    if m.position % 2 = 1 then
      update public.competition_matches set team_a = v_lose
       where competition_id = m.competition_id and stage = 'third';
    else
      update public.competition_matches set team_b = v_lose
       where competition_id = m.competition_id and stage = 'third';
    end if;
  end if;
end
$$;

/** Draws the groups (round robin in each, by the circle method), or clears the draw. */
create function public.draw_match_groups(p_id uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_teams uuid[];
  v_group uuid[];
  v_n int;
  v_count int := 0;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser makes the draw' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  if c.format::text <> 'robot_match' then
    raise exception 'draws are for match play' using errcode = '22023';
  end if;
  if exists (select 1 from public.competition_matches
              where competition_id = p_id and result is not null and result <> 'bye') then
    raise exception 'matches have been played: the draw can''t change' using errcode = '22023';
  end if;
  delete from public.competition_matches where competition_id = p_id;
  update public.competition_teams set match_lot = null where competition_id = p_id;
  -- The lot: a random order, kept as the last tie-breaker and the knockout's seeding.
  with lots as (
    select id, row_number() over (order by random()) as lot
      from public.competition_teams where id in (select public.match_teams(p_id))
  )
  update public.competition_teams t set match_lot = l.lot from lots l where l.id = t.id;
  if c.match_groups = 0 then
    perform public.write_audit('competitions.match_draw', 'competition:' || p_id, null,
      jsonb_build_object('groups', 0), null);
    return 0;
  end if;
  select array_agg(id order by match_lot) into v_teams
    from public.competition_teams where competition_id = p_id and match_lot is not null;
  if coalesce(cardinality(v_teams), 0) < 2 * c.match_groups then
    raise exception 'each group needs at least 2 teams' using errcode = '22023';
  end if;
  for g in 1..c.match_groups loop
    -- Snake order: 1..G, G..1, 1..G, so groups are even.
    select array_agg(v_teams[i] order by i) into v_group
      from generate_series(1, cardinality(v_teams)) i
     where case when ((i - 1) / c.match_groups) % 2 = 0
                then (i - 1) % c.match_groups + 1
                else c.match_groups - (i - 1) % c.match_groups end = g;
    v_n := cardinality(v_group);
    if v_n % 2 = 1 then
      v_group := v_group || array[null::uuid];
      v_n := v_n + 1;
    end if;
    for r in 1..(v_n - 1) loop
      for p in 1..(v_n / 2) loop
        if v_group[p] is not null and v_group[v_n + 1 - p] is not null then
          insert into public.competition_matches
            (competition_id, stage, group_no, round, position, team_a, team_b)
          values (p_id, 'group', g, r, p, v_group[p], v_group[v_n + 1 - p]);
          v_count := v_count + 1;
        end if;
      end loop;
      -- Rotate everyone but the first.
      v_group := array[v_group[1]] || v_group[v_n:v_n] || v_group[2:v_n - 1];
    end loop;
  end loop;
  perform public.write_audit('competitions.match_draw', 'competition:' || p_id, null,
    jsonb_build_object('groups', c.match_groups, 'matches', v_count), null);
  return v_count;
end
$$;

/** Group tables (CP-21): played, won, drawn, lost, scored, conceded, points, place by tie-breakers. */
create function public.match_group_table(p_id uuid)
returns table (group_no smallint, team_id uuid, played int, won int, drawn int, lost int,
  scored int, conceded int, penalties int, points int, place int)
language sql stable security definer
set search_path = ''
as $$
  with c as (select * from public.competitions where id = p_id),
  sides as (
    select m.group_no, m.team_a as team, m.score_a as f, m.score_b as against, m.penalties_a as pen,
           m.result = 'a' as won, m.result = 'draw' as drawn, m.result = 'b' as lost
      from public.competition_matches m
     where m.competition_id = p_id and m.stage = 'group' and m.result in ('a', 'b', 'draw')
    union all
    select m.group_no, m.team_b, m.score_b, m.score_a, m.penalties_b,
           m.result = 'b', m.result = 'draw', m.result = 'a'
      from public.competition_matches m
     where m.competition_id = p_id and m.stage = 'group' and m.result in ('a', 'b', 'draw')
  ),
  members as (
    select distinct m.group_no, x.team
      from public.competition_matches m
      cross join lateral (values (m.team_a), (m.team_b)) x (team)
     where m.competition_id = p_id and m.stage = 'group' and x.team is not null
  ),
  totals as (
    select mb.group_no, mb.team,
           count(s.team)::int as played,
           count(*) filter (where s.won)::int as won,
           count(*) filter (where s.drawn)::int as drawn,
           count(*) filter (where s.lost)::int as lost,
           coalesce(sum(s.f), 0)::int as scored,
           coalesce(sum(s.against), 0)::int as conceded,
           coalesce(sum(s.pen), 0)::int as penalties
      from members mb
      left join sides s on s.group_no = mb.group_no and s.team = mb.team
     group by mb.group_no, mb.team
  ),
  pts as (
    select t.*, (t.won * (select match_win_points from c) + t.drawn * (select match_draw_points from c))::int as points,
           (select match_lot from public.competition_teams where id = t.team) as lot
      from totals t
  )
  select p.group_no, p.team, p.played, p.won, p.drawn, p.lost, p.scored, p.conceded, p.penalties,
         p.points,
         (row_number() over (
            partition by p.group_no
            order by
              (select case tb[1] when 'points' then -p.points when 'difference' then p.conceded - p.scored
                                 when 'scored' then -p.scored when 'penalties' then p.penalties end
                 from (select match_tiebreak as tb from c) x),
              (select case tb[2] when 'points' then -p.points when 'difference' then p.conceded - p.scored
                                 when 'scored' then -p.scored when 'penalties' then p.penalties end
                 from (select match_tiebreak as tb from c) x),
              (select case tb[3] when 'points' then -p.points when 'difference' then p.conceded - p.scored
                                 when 'scored' then -p.scored when 'penalties' then p.penalties end
                 from (select match_tiebreak as tb from c) x),
              (select case tb[4] when 'points' then -p.points when 'difference' then p.conceded - p.scored
                                 when 'scored' then -p.scored when 'penalties' then p.penalties end
                 from (select match_tiebreak as tb from c) x),
              p.lot
          ))::int
    from pts p
$$;

/**
 * Draws the knockout (CP-20): seeds from the group tables (every group's winner, then every
 * group's runner-up, and so on, as many as go through) or, with no groups, from the lot. The
 * bracket is the next power of two; byes go to the top seeds and advance at once.
 */
create function public.draw_knockout(p_id uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_seeds uuid[];
  v_size int := 2;
  v_order int[] := array[1];
  v_next int[];
  v_rounds int;
  v_a uuid;
  v_b uuid;
  v_id uuid;
  v_count int := 0;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser makes the draw' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  if c.format::text <> 'robot_match' then
    raise exception 'draws are for match play' using errcode = '22023';
  end if;
  if exists (select 1 from public.competition_matches
              where competition_id = p_id and stage <> 'group' and result in ('a', 'b')) then
    raise exception 'knockout matches have been played: the draw can''t change' using errcode = '22023';
  end if;
  if c.match_groups > 0 then
    if not exists (select 1 from public.competition_matches where competition_id = p_id and stage = 'group')
       or exists (select 1 from public.competition_matches
                   where competition_id = p_id and stage = 'group' and result is null) then
      raise exception 'finish every group match first' using errcode = '22023';
    end if;
    select array_agg(team_id order by place, group_no) into v_seeds
      from public.match_group_table(p_id) where place <= c.match_advance;
  else
    if not exists (select 1 from public.competition_teams
                    where competition_id = p_id and match_lot is not null) then
      perform public.draw_match_groups(p_id);
    end if;
    select array_agg(id order by match_lot) into v_seeds
      from public.competition_teams where competition_id = p_id and match_lot is not null;
  end if;
  if coalesce(cardinality(v_seeds), 0) < 2 then
    raise exception 'a knockout needs at least 2 teams' using errcode = '22023';
  end if;
  delete from public.competition_matches where competition_id = p_id and stage <> 'group';
  while v_size < cardinality(v_seeds) loop v_size := v_size * 2; end loop;
  -- Seed positions: 1 v last, so the top seeds meet last (1,8,4,5,2,7,3,6 for 8).
  while cardinality(v_order) < v_size loop
    v_next := '{}';
    foreach v_rounds in array v_order loop
      v_next := v_next || array[v_rounds, 2 * cardinality(v_order) + 1 - v_rounds];
    end loop;
    v_order := v_next;
  end loop;
  v_rounds := round(log(2, v_size))::int;
  for r in 1..v_rounds loop
    for p in 1..(v_size / (2 ^ r))::int loop
      v_a := null;
      v_b := null;
      if r = 1 then
        v_a := v_seeds[v_order[2 * p - 1]];
        v_b := v_seeds[v_order[2 * p]];
      end if;
      insert into public.competition_matches
        (competition_id, stage, round, position, team_a, team_b, result)
      values (p_id, 'knockout', r, p, v_a, v_b,
        case when r = 1 and (v_a is null or v_b is null) then 'bye' end)
      returning id into v_id;
      v_count := v_count + 1;
    end loop;
  end loop;
  if c.match_third_place and v_rounds >= 2 then
    insert into public.competition_matches (competition_id, stage, round, position)
    values (p_id, 'third', v_rounds, 1);
  end if;
  for v_id in select id from public.competition_matches
               where competition_id = p_id and stage = 'knockout' and round = 1 and result = 'bye'
  loop
    perform public.advance_match(v_id);
  end loop;
  perform public.write_audit('competitions.knockout_draw', 'competition:' || p_id, null,
    jsonb_build_object('teams', cardinality(v_seeds), 'size', v_size), null);
  return v_count;
end
$$;

-- --- Referees (CP-21) ---------------------------------------------------------------------------

/**
 * A referee (one of the event's judges) records match results, sent from a phone (offline too):
 * [{match, score_a, score_b, penalties_a, penalties_b, result: a|b|draw, dq: a|b|null,
 *   dq_reason, scored_at}]. A later score from the same match replaces an earlier one, until a
 * later match depends on it.
 */
create function public.save_match_results(p_results jsonb) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  s jsonb;
  m public.competition_matches;
  c public.competitions;
  v_at timestamptz;
  v_result text;
  v_dq text;
  v_other text;
  v_saved int := 0;
begin
  if jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) > 200 then
    raise exception 'send up to 200 results at a time' using errcode = '22023';
  end if;
  for s in select * from jsonb_array_elements(p_results) loop
    select * into m from public.competition_matches where id = (s ->> 'match')::uuid;
    if not found or not public.can_judge(m.competition_id) then
      raise exception 'you don''t referee this competition' using errcode = '42501';
    end if;
    select * into c from public.competitions where id = m.competition_id;
    if c.status <> 'open' or now() > c.closes_at + public.competition_grace() then
      raise exception 'this competition isn''t taking results' using errcode = '22023';
    end if;
    if m.team_a is null or m.team_b is null then
      raise exception 'this match doesn''t have both teams yet' using errcode = '22023';
    end if;
    v_result := s ->> 'result';
    v_dq := nullif(s ->> 'dq', '');
    if v_result not in ('a', 'b', 'draw') or (v_result = 'draw' and m.stage <> 'group') then
      raise exception 'a knockout match needs a winner' using errcode = '22023';
    end if;
    v_other := case v_dq when 'a' then 'b' when 'b' then 'a' end;
    if v_dq is not null and v_result is distinct from v_other then
      raise exception 'a disqualified team loses the match' using errcode = '22023';
    end if;
    if c.event_day and exists (select 1 from public.competition_teams t
                                where t.id in (m.team_a, m.team_b)
                                  and coalesce(t.inspection, '') <> 'passed') then
      raise exception 'a team''s robot hasn''t passed inspection' using errcode = '22023';
    end if;
    if m.stage = 'knockout' and m.result is not null and m.result <> v_result and exists (
         select 1 from public.competition_matches n
          where n.competition_id = m.competition_id and n.result in ('a', 'b')
            and ((n.stage = 'knockout' and n.round = m.round + 1 and n.position = (m.position + 1) / 2)
                 or n.stage = 'third')
            and (n.team_a in (m.team_a, m.team_b) or n.team_b in (m.team_a, m.team_b))) then
      raise exception 'the next match already has a result' using errcode = '22023';
    end if;
    v_at := (s ->> 'scored_at')::timestamptz;
    if v_at is null or v_at > now() + interval '2 minutes' then
      raise exception 'when was this match played?' using errcode = '22023';
    end if;
    if m.scored_at is not null and m.scored_at > v_at then
      continue; -- an older score arriving late: the newer one stays
    end if;
    update public.competition_matches
       set score_a = (s ->> 'score_a')::smallint, score_b = (s ->> 'score_b')::smallint,
           penalties_a = coalesce((s ->> 'penalties_a')::smallint, 0),
           penalties_b = coalesce((s ->> 'penalties_b')::smallint, 0),
           result = v_result, disqualified = v_dq,
           dq_reason = case when v_dq is not null then btrim(s ->> 'dq_reason') end,
           referee_id = public.current_adult(), scored_at = v_at, received_at = now()
     where id = m.id;
    perform public.advance_match(m.id);
    v_saved := v_saved + 1;
  end loop;
  return v_saved;
end
$$;

/**
 * The bracket and group tables (CP-22), for the leaderboard page, the big screen, referees and
 * printing: null for a competition that isn't match play. Team names only (a name waiting for a
 * moderator is null); match ids so referees can score.
 */
create function public.competition_bracket(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare c public.competitions;
begin
  select * into c from public.competitions where id = p_id;
  if not found or c.format::text <> 'robot_match' then return null; end if;
  if not (public.can_see_leaderboard(p_id) or public.can_judge(p_id)) then
    raise exception 'this leaderboard isn''t shown to you' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'groups', c.match_groups, 'third_place', c.match_third_place,
    'tiebreak', to_jsonb(c.match_tiebreak),
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object(
               'group', g.group_no, 'team', case when t.needs_check then null else t.name end,
               'played', g.played, 'won', g.won, 'drawn', g.drawn, 'lost', g.lost,
               'scored', g.scored, 'conceded', g.conceded, 'points', g.points, 'place', g.place)
             order by g.group_no, g.place)
        from public.match_group_table(p_id) g
        join public.competition_teams t on t.id = g.team_id), '[]'::jsonb),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'stage', m.stage, 'group', m.group_no, 'round', m.round,
               'position', m.position,
               'a', case when ta.needs_check then null else ta.name end,
               'b', case when tb.needs_check then null else tb.name end,
               'has_a', m.team_a is not null, 'has_b', m.team_b is not null,
               'score_a', m.score_a, 'score_b', m.score_b,
               'penalties_a', m.penalties_a, 'penalties_b', m.penalties_b,
               'result', m.result, 'dq', m.disqualified)
             order by case m.stage when 'group' then 0 when 'knockout' then 1 else 2 end,
                      m.group_no, m.round, m.position)
        from public.competition_matches m
        left join public.competition_teams ta on ta.id = m.team_a
        left join public.competition_teams tb on tb.id = m.team_b
       where m.competition_id = p_id), '[]'::jsonb)
  );
end
$$;

-- Places for certificates (CPT-5) come from the knockout in match play.
create or replace function public.competition_standings(p_id uuid)
returns table (team_id uuid, learner_id uuid, user_id uuid, bracket text, place int)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_final public.competition_matches;
  v_third public.competition_matches;
begin
  if (select format::text from public.competitions where id = p_id) <> 'robot_match' then
    return query
    with results as (
      select e.team_id, e.learner_id, e.user_id, e.status, e.score, e.time_ms, e.saved_at
        from public.competition_entries e
       where e.competition_id = p_id
      union all
      select r.team_id, null::uuid, null::uuid, r.status, r.score, r.time_ms, r.judged_at
        from public.judged_runs(p_id) r
    ), best as (
      select distinct on (coalesce(r.team_id, r.learner_id, r.user_id)) r.*
        from results r
       order by coalesce(r.team_id, r.learner_id, r.user_id),
                (r.status = 'done') desc, r.score desc nulls last, r.time_ms, r.saved_at
    ), bracketed as (
      select b.*,
             case
               when b.team_id is not null then
                 (select public.grade_bracket(max(l.grade)) from public.competition_team_members m
                    join public.learners l on l.id = m.learner_id where m.team_id = b.team_id)
               when b.learner_id is not null then
                 (select public.grade_bracket(l.grade) from public.learners l where l.id = b.learner_id)
               when exists (select 1 from public.organisation_staff st where st.user_id = b.user_id)
                 then 'teachers'
               else 'adults'
             end as bracket
        from best b
    )
    select x.team_id, x.learner_id, x.user_id, x.bracket,
           (row_number() over (
              partition by x.bracket
              order by (x.status = 'done') desc, x.score desc nulls last, x.time_ms, x.saved_at
            ))::int
      from bracketed x;
    return;
  end if;
  select * into v_final from public.competition_matches
   where competition_id = p_id and stage = 'knockout'
   order by round desc limit 1;
  select * into v_third from public.competition_matches
   where competition_id = p_id and stage = 'third';
  return query
    select t.id, null::uuid, null::uuid,
           (select public.grade_bracket(max(l.grade)) from public.competition_team_members tm
              join public.learners l on l.id = tm.learner_id where tm.team_id = t.id),
           case
             when v_final.result in ('a', 'b') and t.id = case v_final.result when 'a' then v_final.team_a else v_final.team_b end then 1
             when v_final.result in ('a', 'b') and t.id in (v_final.team_a, v_final.team_b) then 2
             when v_third.result in ('a', 'b') and t.id = case v_third.result when 'a' then v_third.team_a else v_third.team_b end then 3
             when v_third.id is null and exists (
                    select 1 from public.competition_matches s
                     where s.competition_id = p_id and s.stage = 'knockout'
                       and s.round = v_final.round - 1 and s.result in ('a', 'b')
                       and t.id = case s.result when 'a' then s.team_b else s.team_a end) then 3
             else 99
           end
      from public.competition_teams t
     where t.competition_id = p_id
       and exists (select 1 from public.competition_matches m
                    where m.competition_id = p_id and t.id in (m.team_a, m.team_b));
end
$$;

revoke all on function public.is_robot_format(public.competition_format),
  public.set_match_rules(uuid, int, int, boolean, text[], int, int), public.match_teams(uuid),
  public.advance_match(uuid), public.draw_match_groups(uuid), public.match_group_table(uuid),
  public.draw_knockout(uuid), public.save_match_results(jsonb), public.competition_bracket(uuid)
  from public, anon, authenticated;
grant execute on function public.set_match_rules(uuid, int, int, boolean, text[], int, int),
  public.draw_match_groups(uuid), public.draw_knockout(uuid), public.save_match_results(jsonb)
  to authenticated;
grant execute on function public.competition_bracket(uuid) to anon, authenticated;
