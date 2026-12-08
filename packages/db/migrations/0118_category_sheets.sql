-- Event builder EV-23 and EV-18 per category (EV-g, part 1): each team plays its own category's
-- score sheet and field draw. Until now the referee's phone and the database always used the sheet
-- for all, so an event with a sheet per category (Junior and Senior) could not be scored.
--
-- The judge's phone gets each team's category (team_bracket: a guest team's from its members'
-- birth years, a platform team's grade band), picks that category's sheet and, when the template's
-- field draw (block version 2) names categories, shows the draw only for those. The database
-- checks and totals a round against the team's own sheet; a category with no sheet of its own
-- falls back to the sheet for all (competition_sheet, migration 0107).

/** The judge's event: teams carry their category (EV-18 per category). */
create or replace function public.judge_competition(p_id uuid)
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
                      'inspection', case when c.event_day then coalesce(t.inspection, 'none') end,
                      'category', public.team_bracket(t.id))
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

/** Each mission round is checked against the team's own category's sheet. */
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
    if v_missions and public.competition_sheet(c.id, public.team_bracket(v_team)) is null then
      raise exception 'this event has no score sheet' using errcode = '22023';
    end if;
    if v_missions
       and public.mission_points(public.competition_sheet(c.id, public.team_bracket(v_team)), s -> 'counts') is null then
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

/** A score's points: the rubric's, or the team's category sheet's from the counts. */
create function public.score_points(p_id uuid, p_team uuid, p_rubric jsonb, p_counts jsonb)
returns int
language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.rubric_points(p_rubric),
                  case when p_counts is not null
                       then public.mission_points(
                              public.competition_sheet(p_id, public.team_bracket(p_team)),
                              p_counts) end)
$$;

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
           public.score_points(p_id, s.team_id, s.rubric, s.counts) as points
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
           s.did_not_finish, public.score_points(p_id, s.team_id, s.rubric, s.counts), r.time_ms, r.score,
           r.flagged
      from public.competition_scores s
      join public.competition_teams t on t.id = s.team_id
      left join public.adults a on a.user_id = s.judge_id
      left join public.judged_runs(p_id) r on r.team_id = s.team_id and r.run = s.run
     where s.competition_id = p_id
     order by t.name, s.run, s.head desc, a.display_name;
end
$$;

drop function public.score_points(uuid, jsonb, jsonb);
revoke all on function public.score_points(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
