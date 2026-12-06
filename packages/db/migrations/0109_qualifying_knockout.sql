-- Event builder EV-e part 2b (docs/specs/event-builder.md EV-21, EV-22): a mission event's
-- qualifying ranking and its knockout by score, worked out here from the judged runs so every
-- screen shows the same order. The ranking follows the template's qualifying block (best round,
-- sum, average or best n; tie-breakers in order, the last a draw by lot from the competition and
-- team ids, the same on every phone); packages/events rankQualifying does the same sums. The
-- knockout follows the template's knockout_score block: the top 4, 8 or 16 crossed (1 v last),
-- the higher score wins, a tie is replayed, a tie again goes to the better qualifying rank; a
-- third-place match when the template has one. The head judge or organiser records each heat.

/** A draw by lot for one team: a number from the competition's and team's ids. */
create function public.qualifying_lot(p_id uuid, p_team uuid) returns numeric
language sql immutable
set search_path = ''
as $$
  select (('x' || substr(md5(p_id::text || p_team::text), 1, 7))::bit(28)::int)::numeric
$$;

/**
 * The qualifying ranking (EV-21): each team's round points (null when it didn't play the round),
 * its penalties, the ranking value, its place (shared when still level after every tie-breaker)
 * and the tie-breaker that put it below the team above, if they had the same value.
 */
create function public.qualifying_ranking(p_id uuid)
returns table (team_id uuid, rounds jsonb, penalties int, value numeric, place int,
  decided_by text)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  q jsonb := coalesce(public.competition_scoring_of(p_id) -> 'qualifying',
    '{"rounds": 3, "rank_by": "best", "best_n": 1, "tiebreak": []}'::jsonb);
  v_rounds int := least(greatest(coalesce((q ->> 'rounds')::int, 3), 1), 10);
  v_by text := coalesce(q ->> 'rank_by', 'best');
  v_n int := greatest(coalesce((q ->> 'best_n')::int, 1), 1);
  v_ties text[] := coalesce(
    (select array_agg(x order by i) from jsonb_array_elements_text(q -> 'tiebreak')
       with ordinality as e(x, i)), '{}');
  v_sheet jsonb := public.competition_sheet(p_id, null);
begin
  return query
  with runs as (
    select r.team_id, r.run, case when r.status = 'done' then r.score else 0 end as points
      from public.judged_runs(p_id) r
     where r.run <= v_rounds
  ),
  pen as (
    -- Penalties per run: the head judge's count, otherwise the judges' average.
    select s.team_id, s.run,
           coalesce(max(p.n) filter (where s.head), round(avg(p.n))::int) as n
      from public.competition_scores s
     cross join lateral (
       select coalesce(sum(case when jsonb_typeof(s.counts -> (x ->> 'id')) = 'number'
                                then (s.counts ->> (x ->> 'id'))::int else 0 end), 0)::int as n
         from jsonb_array_elements(coalesce(v_sheet -> 'penalties', '[]'::jsonb)) x
     ) p
     where s.competition_id = p_id and s.run <= v_rounds
     group by s.team_id, s.run
  ),
  teams as (
    select t.id from public.competition_teams t
     where t.competition_id = p_id
       and t.checked_in is distinct from 'absent'
       and t.inspection is distinct from 'failed'
       and (t.checked_in is not null or exists (select 1 from runs where runs.team_id = t.id))
  ),
  team_rows as (
    select t.id,
           (select jsonb_agg(to_jsonb((select r.points from runs r
                                        where r.team_id = t.id and r.run = g)) order by g)
              from generate_series(1, v_rounds) g) as rounds,
           array(select r.points from runs r where r.team_id = t.id order by r.points desc)
             as played,
           coalesce((select sum(p.n) from pen p where p.team_id = t.id), 0)::int as penalties
      from teams t
  ),
  valued as (
    select r.*,
           (case v_by
              when 'sum' then coalesce((select sum(x) from unnest(r.played) x), 0)
              when 'average' then round(coalesce((select sum(x) from unnest(r.played) x), 0)
                                        / v_rounds::numeric, 2)
              when 'best_n' then coalesce((select sum(x) from unnest(r.played[1:v_n]) x), 0)
              else coalesce(r.played[1], 0)
            end)::numeric as value
      from team_rows r
  ),
  keyed as (
    select v.*,
           array[v.value] || array(
             select case tb
                      when 'highest_round' then coalesce(v.played[1], 0)
                      when 'total' then coalesce((select sum(x) from unnest(v.played) x), 0)
                      when 'fewest_absences' then -(v_rounds - cardinality(v.played))
                      when 'fewest_penalties' then -v.penalties
                      when 'lot' then public.qualifying_lot(p_id, v.id)
                      else 0
                    end::numeric
               from unnest(v_ties) with ordinality as u(tb, i) order by i
           ) as k
      from valued v
  ),
  placed as (
    select k.*,
           (rank() over (order by k.k desc))::int as place,
           lag(k.k) over (order by k.k desc, k.id) as above,
           row_number() over (order by k.k desc, k.id) as n
      from keyed k
  )
  select p.id, p.rounds, p.penalties, p.value, p.place,
         case when p.above is not null and p.above[1] = p.k[1] and p.above <> p.k then
           (select v_ties[i - 1] from generate_series(2, cardinality(p.k)) i
             where p.above[i] <> p.k[i] order by i limit 1)
         end
    from placed p
   order by p.n;
end
$$;

/** Recorded knockout heats: stage 16, 8, 4 or 2 (the final), or 3 for the third-place match. */
create table public.competition_knockout_heats (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  stage smallint not null check (stage in (2, 3, 4, 8, 16)),
  slot smallint not null check (slot between 1 and 8),
  team_a uuid not null references public.competition_teams (id) on delete cascade,
  team_b uuid not null references public.competition_teams (id) on delete cascade,
  score_a int not null check (score_a between -10000 and 10000),
  score_b int not null check (score_b between -10000 and 10000),
  replay_a int check (replay_a between -10000 and 10000),
  replay_b int check (replay_b between -10000 and 10000),
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now(),
  primary key (competition_id, stage, slot),
  check ((replay_a is null) = (replay_b is null)),
  check (replay_a is null or score_a = score_b)
);
alter table public.competition_knockout_heats enable row level security;
revoke all on public.competition_knockout_heats from public, anon, authenticated;

/**
 * The knockout (EV-22) from the qualifying ranking and the recorded heats: every heat in order,
 * its teams (null until the heats before it are decided), scores, replay, winner and how it was
 * decided ('score', 'replay', 'rank'; 'replay' with no winner when a tie waits for its replay).
 * A recorded heat counts only while its teams are still the ones the bracket puts there.
 */
create function public.knockout_bracket(p_id uuid)
returns table (stage smallint, slot smallint, team_a uuid, team_b uuid, score_a int,
  score_b int, replay_a int, replay_b int, winner uuid, decided_by text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  ko jsonb := public.competition_scoring_of(p_id) -> 'knockout';
  v_ranked uuid[];
  v_size int;
  v_order int[] := array[1];
  v_next int[];
  v_pairs uuid[];
  v_winners uuid[];
  v_losers uuid[];
  v_semi_losers uuid[];
  h public.competition_knockout_heats;
  a uuid;
  b uuid;
  w uuid;
  by_ text;
  i int;
begin
  if ko is null then
    return;
  end if;
  v_ranked := array(select r.team_id from public.qualifying_ranking(p_id) r);
  v_size := least(coalesce((ko ->> 'advance')::int, 4), coalesce(cardinality(v_ranked), 0));
  if v_size < 2 then
    return;
  end if;
  v_size := (2 ^ floor(log(2, v_size)))::int;
  while cardinality(v_order) < v_size loop
    v_next := '{}';
    foreach i in array v_order loop
      v_next := v_next || array[i, cardinality(v_order) * 2 + 1 - i];
    end loop;
    v_order := v_next;
  end loop;
  v_pairs := array(select v_ranked[x] from unnest(v_order) with ordinality u(x, n) order by n);

  while cardinality(v_pairs) >= 2 loop
    v_winners := '{}';
    v_losers := '{}';
    for i in 1 .. cardinality(v_pairs) / 2 loop
      a := v_pairs[2 * i - 1];
      b := v_pairs[2 * i];
      w := null;
      by_ := null;
      h := null;
      if a is not null and b is not null then
        select * into h from public.competition_knockout_heats k
         where k.competition_id = p_id and k.stage = cardinality(v_pairs) and k.slot = i
           and k.team_a = a and k.team_b = b;
      end if;
      if h.score_a is not null then
        if h.score_a <> h.score_b then
          w := case when h.score_a > h.score_b then a else b end;
          by_ := 'score';
        elsif h.replay_a is null then
          by_ := 'replay';
        elsif h.replay_a <> h.replay_b then
          w := case when h.replay_a > h.replay_b then a else b end;
          by_ := 'replay';
        else
          -- Still level: the better qualifying rank (a is always the higher seed).
          w := case when array_position(v_ranked, a) < array_position(v_ranked, b) then a else b end;
          by_ := 'rank';
        end if;
      end if;
      return query select cardinality(v_pairs)::smallint, i::smallint, a, b, h.score_a,
        h.score_b, h.replay_a, h.replay_b, w, by_;
      v_winners := array_append(v_winners, w);
      v_losers := array_append(v_losers, case when w is null then null when w = a then b else a end);
    end loop;
    if cardinality(v_pairs) = 4 then
      v_semi_losers := v_losers;
    end if;
    -- The winners meet in order, the higher seed first (as team a).
    v_next := '{}';
    v_pairs := '{}';
    for i in 1 .. cardinality(v_winners) / 2 loop
      a := v_winners[2 * i - 1];
      b := v_winners[2 * i];
      if a is not null and b is not null
         and array_position(v_ranked, b) < array_position(v_ranked, a) then
        v_pairs := v_pairs || array[b, a];
      else
        v_pairs := v_pairs || array[a, b];
      end if;
    end loop;
  end loop;

  if coalesce((ko ->> 'third_place')::boolean, false) and v_semi_losers is not null then
    a := v_semi_losers[1];
    b := v_semi_losers[2];
    if a is not null and b is not null and array_position(v_ranked, b) < array_position(v_ranked, a)
    then
      a := v_semi_losers[2];
      b := v_semi_losers[1];
    end if;
    w := null;
    by_ := null;
    h := null;
    if a is not null and b is not null then
      select * into h from public.competition_knockout_heats k
       where k.competition_id = p_id and k.stage = 3 and k.slot = 1
         and k.team_a = a and k.team_b = b;
    end if;
    if h.score_a is not null then
      if h.score_a <> h.score_b then
        w := case when h.score_a > h.score_b then a else b end;
        by_ := 'score';
      elsif h.replay_a is null then
        by_ := 'replay';
      elsif h.replay_a <> h.replay_b then
        w := case when h.replay_a > h.replay_b then a else b end;
        by_ := 'replay';
      else
        w := a;
        by_ := 'rank';
      end if;
    end if;
    return query select 3::smallint, 1::smallint, a, b, h.score_a, h.score_b, h.replay_a,
      h.replay_b, w, by_;
  end if;
end
$$;

/** May the caller see this event's ranking and knockout? Its leaderboard's viewers and its crew. */
create function public.sees_event_results(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.can_see_leaderboard(p_id) or public.runs_event_day(p_id)
$$;

/** A team's name for these screens (null while a moderator checks it). */
create function public.shown_team_name(p_team uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select case when t.needs_check then null else t.name end
    from public.competition_teams t where t.id = p_team
$$;

/** The event's results for the screens: the qualifying ranking and the knockout, with names. */
create function public.competition_event_results(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.sees_event_results(p_id) then
    raise exception 'these results aren''t shown to you' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'qualifying', public.competition_scoring_of(p_id) -> 'qualifying',
    'knockout', public.competition_scoring_of(p_id) -> 'knockout',
    'records', public.is_head_judge(p_id) and public.runs_event_day(p_id),
    'ranking', coalesce((
      select jsonb_agg(jsonb_build_object(
               'team', r.team_id, 'name', public.shown_team_name(r.team_id), 'rounds', r.rounds,
               'penalties', r.penalties, 'value', r.value, 'place', r.place,
               'decided_by', r.decided_by))
        from public.qualifying_ranking(p_id) r), '[]'::jsonb),
    'heats', coalesce((
      select jsonb_agg(jsonb_build_object(
               'stage', k.stage, 'slot', k.slot, 'a', k.team_a, 'b', k.team_b,
               'a_name', public.shown_team_name(k.team_a),
               'b_name', public.shown_team_name(k.team_b), 'score_a', k.score_a,
               'score_b', k.score_b, 'replay_a', k.replay_a, 'replay_b', k.replay_b,
               'winner', k.winner, 'decided_by', k.decided_by))
        from public.knockout_bracket(p_id) k), '[]'::jsonb)
  );
end
$$;

/**
 * The head judge or organiser records a knockout heat's scores (and its replay after a tie). The
 * heat's teams must be the ones the bracket puts there now; recording again corrects it.
 */
create function public.record_knockout_heat(p_id uuid, p_stage int, p_slot int, p_score_a int,
  p_score_b int, p_replay_a int default null, p_replay_b int default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_a uuid;
  v_b uuid;
begin
  if not (public.is_head_judge(p_id) and public.runs_event_day(p_id)) then
    raise exception 'only the head judge or organiser records knockout heats'
      using errcode = '42501';
  end if;
  select k.team_a, k.team_b into v_a, v_b from public.knockout_bracket(p_id) k
   where k.stage = p_stage and k.slot = p_slot;
  if v_a is null or v_b is null then
    raise exception 'that heat''s teams aren''t known yet' using errcode = '22023';
  end if;
  if (p_replay_a is null) <> (p_replay_b is null) then
    raise exception 'a replay needs both scores' using errcode = '22023';
  end if;
  if p_replay_a is not null and p_score_a <> p_score_b then
    raise exception 'only a tied heat is replayed' using errcode = '22023';
  end if;
  insert into public.competition_knockout_heats (competition_id, stage, slot, team_a, team_b,
    score_a, score_b, replay_a, replay_b, recorded_by)
  values (p_id, p_stage, p_slot, v_a, v_b, p_score_a, p_score_b, p_replay_a, p_replay_b,
    auth.uid())
  on conflict (competition_id, stage, slot) do update
    set team_a = excluded.team_a, team_b = excluded.team_b, score_a = excluded.score_a,
        score_b = excluded.score_b, replay_a = excluded.replay_a, replay_b = excluded.replay_b,
        recorded_by = excluded.recorded_by, recorded_at = now();
end
$$;

revoke all on function public.qualifying_lot(uuid, uuid), public.qualifying_ranking(uuid),
  public.knockout_bracket(uuid), public.sees_event_results(uuid), public.shown_team_name(uuid),
  public.competition_event_results(uuid),
  public.record_knockout_heat(uuid, int, int, int, int, int, int)
  from public, anon, authenticated;
grant execute on function public.competition_event_results(uuid) to anon, authenticated;
grant execute on function public.record_knockout_heat(uuid, int, int, int, int, int, int)
  to authenticated;
