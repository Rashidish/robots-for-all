-- Event builder EV-d part 2 (docs/specs/event-builder.md EV-17, EV-18, EV-23): events scored on a
-- mission score sheet run as the robot_missions format. The referee's phone sends the counts per
-- item and penalty, never a total; the database checks them against the sheet published with the
-- template and computes the points itself (packages/events scoreSheet does the same sums), so every
-- total can be recomputed and audited. A round's best score counts, as on the other judged formats.
-- For now a platform team plays the sheet for all; sheets per category apply with guest teams' runs
-- (EV-e).

-- --- The format ---------------------------------------------------------------------------------

create or replace function public.is_robot_format(p_format public.competition_format) returns boolean
language sql immutable
set search_path = ''
as $$ select p_format::text in ('robot_timed', 'robot_showcase', 'robot_match', 'robot_missions') $$;

create or replace function public.format_template(p_format public.competition_format) returns text
language sql immutable
set search_path = ''
as $$
  select case p_format
    when 'sim_challenge' then 'simulator-challenge'
    when 'season_run' then 'season-skills-run'
    when 'maze_day' then 'surprise-maze-day'
    when 'robot_timed' then 'timed-run'
    when 'robot_showcase' then 'showcase'
    when 'robot_match' then 'robot-matches'
    when 'robot_missions' then 'mission-day'
  end
$$;

-- --- Sheets published with templates -------------------------------------------------------------

-- What the referee's phone needs from a mission template: its sheets (mission_sheet), round timer
-- and field draw settings, as published. A version's scoring never changes once recorded.
alter table public.event_templates add column scoring jsonb;
alter table public.event_templates add constraint event_templates_scoring check (
  format::text <> 'robot_missions'
  or (jsonb_typeof(scoring -> 'sheets') = 'array' and jsonb_array_length(scoring -> 'sheets') >= 1)
);

insert into public.event_templates (id, version, format, scoring)
values ('mission-day', 1, 'robot_missions', '{"sheets":[{"category":"all","items":[{"id":"block_in_zone","label":"Block pushed into its zone","points":10,"max":4},{"id":"flag_raised","label":"Flag raised","points":15,"max":1},{"id":"robot_home","label":"Robot back home at the end","points":10,"max":1}],"bonuses":[{"id":"all_blocks","label":"Every block in its zone","points":10,"all_of":[{"item":"block_in_zone","at_least":4}]}],"penalties":[{"id":"robot_touched","label":"Robot touched during the run","points":5,"max":5}],"floor_zero":true}],"timer":{"seconds":120,"direction":"down","start":"timer_first","reset":"keep_time_and_penalties","early_stop":true},"draw":{"positions":6,"pieces":[{"id":"block","label":"Block","count":4}],"when":"each_round","mirrored":true}}'::jsonb);

drop function public.record_event_template(text, int, public.competition_format, boolean);
/**
 * A competition manager records a template version published in the back office (after its
 * approval merges), or takes it away from new events (existing events keep it, EV-5). A mission
 * template also brings its scoring (sheets, timer, draw), kept as first recorded.
 */
create function public.record_event_template(p_id text, p_version int,
  p_format public.competition_format, p_available boolean, p_scoring jsonb default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('competition_manager') then
    raise exception 'only competition managers publish event templates' using errcode = '42501';
  end if;
  insert into public.event_templates (id, version, format, available, recorded_by, scoring)
    values (p_id, p_version, p_format, p_available, auth.uid(),
            case when p_format::text = 'robot_missions' then p_scoring end)
    on conflict (id, version) do update
      set available = excluded.available, recorded_at = now(), recorded_by = excluded.recorded_by,
          scoring = coalesce(public.event_templates.scoring, excluded.scoring)
      where public.event_templates.format = excluded.format;
  if not found then
    raise exception 'that template version runs as another format' using errcode = '22023';
  end if;
  perform public.write_audit('events.template_' || case when p_available then 'published'
    else 'withdrawn' end, 'event_template:' || p_id,
    null, jsonb_build_object('version', p_version, 'format', p_format), null);
end
$$;
revoke all on function public.record_event_template(text, int, public.competition_format, boolean,
  jsonb) from public, anon;
grant execute on function public.record_event_template(text, int, public.competition_format,
  boolean, jsonb) to authenticated;

/** A competition's scoring (sheets, timer, draw) from the template version it runs. */
create function public.competition_scoring_of(p_id uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select t.scoring from public.competitions c
    join public.event_templates t on t.id = c.template_id and t.version = c.template_version
   where c.id = p_id
$$;

/** The sheet a team plays: its category's, else the one for all (null when there is none). */
create function public.competition_sheet(p_id uuid, p_category text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select s from jsonb_array_elements(public.competition_scoring_of(p_id) -> 'sheets') s
   where s ->> 'category' = coalesce(p_category, 'all') or s ->> 'category' = 'all'
   order by (s ->> 'category' = 'all')
   limit 1
$$;

/** For the referee's phone: the event's sheets, round timer and field draw (judges only). */
create function public.competition_scoring(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_judge(p_id) then
    raise exception 'you don''t judge this competition' using errcode = '42501';
  end if;
  return public.competition_scoring_of(p_id)
    || jsonb_build_object('template', (select template_id from public.competitions where id = p_id));
end
$$;

/**
 * A round's points on a mission sheet from the referee's counts (items and penalties by id), or
 * null when a count can't be right (not on the sheet, not a whole number from 0, over the
 * maximum). Items score points per count, a bonus when all its conditions hold, a penalty takes
 * points off; floor_zero keeps the total from going below zero. packages/events scoreSheet is the
 * same sum (its tests and these share the examples).
 */
create function public.mission_points(p_sheet jsonb, p_counts jsonb) returns int
language plpgsql immutable
set search_path = ''
as $$
declare
  k text;
  v jsonb;
  line jsonb;
  cond jsonb;
  n int;
  met boolean;
  total int := 0;
begin
  if jsonb_typeof(p_sheet) is distinct from 'object'
     or jsonb_typeof(p_counts) is distinct from 'object' then
    return null;
  end if;
  for k, v in select * from jsonb_each(p_counts) loop
    if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric)
       or (v #>> '{}')::numeric not between 0 and 100 then
      return null;
    end if;
    if not exists (
      select 1 from jsonb_array_elements(coalesce(p_sheet -> 'items', '[]'::jsonb)
                                         || coalesce(p_sheet -> 'penalties', '[]'::jsonb)) x
       where x ->> 'id' = k) then
      return null;
    end if;
  end loop;
  for line in select * from jsonb_array_elements(coalesce(p_sheet -> 'items', '[]'::jsonb)) loop
    n := coalesce((p_counts ->> (line ->> 'id'))::int, 0);
    if line ? 'max' and n > (line ->> 'max')::int then
      return null;
    end if;
    total := total + n * (line ->> 'points')::int;
  end loop;
  for line in select * from jsonb_array_elements(coalesce(p_sheet -> 'bonuses', '[]'::jsonb)) loop
    met := true;
    for cond in select * from jsonb_array_elements(line -> 'all_of') loop
      if coalesce((p_counts ->> (cond ->> 'item'))::int, 0) < (cond ->> 'at_least')::int then
        met := false;
      end if;
    end loop;
    if met then
      total := total + (line ->> 'points')::int;
    end if;
  end loop;
  for line in select * from jsonb_array_elements(coalesce(p_sheet -> 'penalties', '[]'::jsonb)) loop
    n := coalesce((p_counts ->> (line ->> 'id'))::int, 0);
    if line ? 'max' and n > (line ->> 'max')::int then
      return null;
    end if;
    total := total - n * (line ->> 'points')::int;
  end loop;
  if coalesce((p_sheet ->> 'floor_zero')::boolean, false) then
    total := greatest(total, 0);
  end if;
  return total;
end
$$;

-- --- Scores -------------------------------------------------------------------------------------

-- The referee's counts for a mission round (the points are always computed from them).
alter table public.competition_scores add column counts jsonb;

/**
 * A judge sends scores (a batch kept on their phone). Each is checked: a team in this
 * competition, a judged format, judged inside the window (on the phone's clock, checked against
 * the server's) and a whole score; a mission round's counts are checked against the event's
 * sheet. Returns how many were saved or corrected.
 */
create or replace function public.save_judge_scores(p_scores jsonb) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  s jsonb;
  c public.competitions;
  v_team uuid;
  v_at timestamptz;
  v_head boolean;
  v_last timestamptz;
  v_missions boolean;
  v_saved int := 0;
begin
  if jsonb_typeof(p_scores) <> 'array' or jsonb_array_length(p_scores) > 200 then
    raise exception 'send up to 200 scores at a time' using errcode = '22023';
  end if;
  for s in select * from jsonb_array_elements(p_scores) loop
    select * into c from public.competitions where id = (s ->> 'competition')::uuid;
    if not found or not public.can_judge(c.id) then
      raise exception 'you don''t judge this competition' using errcode = '42501';
    end if;
    if c.format::text not in ('robot_timed', 'robot_showcase', 'robot_missions')
       or c.status <> 'open' then
      raise exception 'this competition has no judged runs' using errcode = '22023';
    end if;
    v_missions := c.format::text = 'robot_missions';
    select t.id into v_team from public.competition_teams t
     where t.id = (s ->> 'team')::uuid and t.competition_id = c.id;
    if v_team is null then
      raise exception 'this team isn''t in this competition' using errcode = '22023';
    end if;
    v_head := coalesce((s ->> 'head')::boolean, false) and public.is_head_judge(c.id);
    v_at := (s ->> 'judged_at')::timestamptz;
    -- Judges score during the event; a head judge may decide a run afterwards (the grace days).
    v_last := c.closes_at;
    if v_head then
      v_last := v_last + public.competition_grace();
    end if;
    if v_at is null or v_at < c.opens_at - interval '1 day' or v_at > v_last
       or v_at > now() + interval '2 minutes' then
      raise exception 'this score was made outside the competition''s dates' using errcode = '22023';
    end if;
    if now() > c.closes_at + public.competition_grace() then
      raise exception 'this competition closed more than 7 days ago' using errcode = '22023';
    end if;
    if c.format = 'robot_timed' and not coalesce((s ->> 'did_not_finish')::boolean, false)
       and (s ->> 'time_ms') is null then
      raise exception 'a timed run needs its time' using errcode = '22023';
    end if;
    if c.format = 'robot_showcase' and public.rubric_points(s -> 'rubric') is null then
      raise exception 'score all four criteria from 0 to 5' using errcode = '22023';
    end if;
    if v_missions and public.competition_sheet(c.id, null) is null then
      raise exception 'this event has no score sheet' using errcode = '22023';
    end if;
    if v_missions
       and public.mission_points(public.competition_sheet(c.id, null), s -> 'counts') is null then
      raise exception 'enter whole counts within the score sheet''s limits' using errcode = '22023';
    end if;
    begin
      insert into public.competition_scores as x
        (id, competition_id, team_id, judge_id, head, run, time_ms, penalties, did_not_finish,
         rubric, counts, judged_at)
      values (
        (s ->> 'id')::uuid, c.id, v_team, public.current_adult(), v_head,
        coalesce((s ->> 'run')::smallint, 1),
        case when c.format = 'robot_timed' then (s ->> 'time_ms')::int end,
        case when c.format = 'robot_timed' then coalesce((s ->> 'penalties')::smallint, 0) else 0 end,
        c.format = 'robot_timed' and coalesce((s ->> 'did_not_finish')::boolean, false),
        case when c.format = 'robot_showcase' then s -> 'rubric' end,
        case when v_missions then s -> 'counts' end,
        v_at)
      on conflict (team_id, run, judge_id) do update
        set time_ms = excluded.time_ms, penalties = excluded.penalties,
            did_not_finish = excluded.did_not_finish, rubric = excluded.rubric,
            counts = excluded.counts,
            head = excluded.head, judged_at = excluded.judged_at, received_at = now()
        where x.id = excluded.id or x.judged_at <= excluded.judged_at;
      exception when unique_violation then
        null; -- this phone id is already saved (for another run): nothing to change
    end;
    v_saved := v_saved + 1;
  end loop;
  return v_saved;
end
$$;

/** A score's points: the rubric's, or the mission sheet's from the counts. */
create function public.score_points(p_id uuid, p_rubric jsonb, p_counts jsonb) returns int
language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.rubric_points(p_rubric),
                  case when p_counts is not null
                       then public.mission_points(public.competition_sheet(p_id, null), p_counts) end)
$$;

/**
 * Each team's judged runs: the head judge's score if there is one, else the judges' average (one
 * judge's score stands); flagged when two or more judges differ too much (CP-8: more than 10% of
 * the time, finished against did not finish, or more than 3 points, or 10% on a mission sheet).
 * Timed runs are ranked by time with penalties; showcase and mission runs by points.
 */
create or replace function public.judged_runs(p_id uuid)
returns table (team_id uuid, run smallint, status text, score int, time_ms int,
  judged_at timestamptz, judges int, flagged boolean)
language sql stable security definer
set search_path = ''
as $$
  with c as (select * from public.competitions where id = p_id),
  totals as (
    select s.team_id, s.run, s.head, s.judged_at, s.did_not_finish,
           case when (select format from c) = 'robot_timed'
                then s.time_ms + s.penalties * 5000 end as ms,
           public.score_points(p_id, s.rubric, s.counts) as points
      from public.competition_scores s
     where s.competition_id = p_id
  ),
  runs as (
    select t.team_id, t.run,
           bool_or(t.head) as decided,
           count(*)::int as judges,
           max(t.judged_at) as judged_at,
           -- A head judge's score is final; otherwise the average.
           coalesce(max(t.ms) filter (where t.head), avg(t.ms)::int) as ms,
           coalesce(max(t.points) filter (where t.head), round(avg(t.points))::int) as points,
           coalesce(bool_or(t.did_not_finish) filter (where t.head),
                    bool_and(t.did_not_finish)) as dnf,
           max(t.ms) - min(t.ms) as ms_gap,
           max(t.points) - min(t.points) as point_gap,
           avg(t.ms) as ms_mean,
           avg(abs(t.points)) as point_mean,
           bool_or(t.did_not_finish) <> bool_and(t.did_not_finish) as dnf_split
      from totals t
     group by t.team_id, t.run
  )
  select r.team_id, r.run,
         case when r.dnf then 'failed' else 'done' end,
         r.points, case when r.dnf then null else r.ms end, r.judged_at, r.judges,
         not r.decided and r.judges >= 2 and (
           r.dnf_split or coalesce(r.point_gap > greatest(3, 0.1 * r.point_mean), false)
           or coalesce(r.ms_gap > 0.1 * r.ms_mean, false))
    from runs r
$$;

/** For head judges: every judge's score for every run, with the result and its flag. */
create or replace function public.judge_scores_list(p_id uuid)
returns table (team text, run smallint, judge text, head boolean, time_ms int, penalties smallint,
  did_not_finish boolean, points int, result_ms int, result_points int, flagged boolean)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_head_judge(p_id) then
    raise exception 'only a head judge can see every judge''s scores' using errcode = '42501';
  end if;
  return query
    select t.name, s.run, coalesce(a.display_name, '—'), s.head, s.time_ms, s.penalties,
           s.did_not_finish, public.score_points(p_id, s.rubric, s.counts), r.time_ms, r.score,
           r.flagged
      from public.competition_scores s
      join public.competition_teams t on t.id = s.team_id
      left join public.adults a on a.user_id = s.judge_id
      left join public.judged_runs(p_id) r on r.team_id = s.team_id and r.run = s.run
     where s.competition_id = p_id
     order by t.name, s.run, s.head desc, a.display_name;
end
$$;

revoke all on function public.competition_scoring_of(uuid), public.competition_sheet(uuid, text),
  public.competition_scoring(uuid), public.mission_points(jsonb, jsonb),
  public.score_points(uuid, jsonb, jsonb)
  from public, anon;
revoke all on function public.competition_scoring_of(uuid), public.competition_sheet(uuid, text),
  public.score_points(uuid, jsonb, jsonb)
  from authenticated;
grant execute on function public.competition_scoring(uuid) to authenticated;
