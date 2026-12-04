-- Competitions: one judge is enough (owner decision 2026-12-04; spec CP-8). Venues often have
-- only one judge, so a run scored by one judge stands and is never flagged for it. A second judge
-- is asked for, not required: when two or more judges score a run, their scores are averaged and
-- a big difference (more than 10% of the time, 3 rubric points, or finished against did not
-- finish) still goes to a head judge. Official events start with "ask for a second judge" on, and
-- their competition managers can turn it off, as organisers can for their own.

drop trigger competitions_official_two_judges on public.competitions;
drop function public.official_two_judges();

/** New official events ask for a second judge; anyone running the event can change that. */
create function public.official_two_judges() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.two_judges := new.two_judges or new.official;
  return new;
end
$$;
create trigger competitions_official_two_judges before insert on public.competitions
  for each row execute function public.official_two_judges();

/**
 * Each team's judged runs: the head judge's score if there is one, else the judges' average (one
 * judge's score stands); flagged when two or more judges differ too much (CP-8). Timed runs are
 * ranked by time with penalties; showcase runs by points.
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
           public.rubric_points(s.rubric) as points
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
           bool_or(t.did_not_finish) <> bool_and(t.did_not_finish) as dnf_split
      from totals t
     group by t.team_id, t.run
  )
  select r.team_id, r.run,
         case when r.dnf then 'failed' else 'done' end,
         r.points, case when r.dnf then null else r.ms end, r.judged_at, r.judges,
         not r.decided and r.judges >= 2 and (
           r.dnf_split or coalesce(r.point_gap, 0) > 3
           or coalesce(r.ms_gap > 0.1 * r.ms_mean, false))
    from runs r
$$;

/** Ask for a second judge per run, or not: organisers, or competition managers for official events. */
create or replace function public.set_competition_two_judges(p_id uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before boolean;
begin
  if not public.confirms_results(p_id) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  select two_judges into v_before from public.competitions where id = p_id;
  update public.competitions set two_judges = coalesce(p_on, false) where id = p_id;
  perform public.write_audit('competitions.two_judges', 'competition:' || p_id,
    jsonb_build_object('on', v_before), jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;

revoke all on function public.official_two_judges() from public, anon, authenticated;

-- The back office's list of official events shows whether a second judge is asked for.
drop function public.official_competitions();
create function public.official_competitions()
returns table (id uuid, name text, description text, format public.competition_format,
  world_id text, brackets text[], opens_at timestamptz, closes_at timestamptz, team_min smallint,
  team_max smallint, max_attempts smallint, maze_number int, status text, entrants int,
  entries int, two_judges boolean)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can see this' using errcode = '42501';
  end if;
  return query
    select c.id, c.name, c.description, c.format, c.world_id, c.brackets, c.opens_at, c.closes_at,
           c.team_min, c.team_max, c.max_attempts, c.maze_number, c.status,
           (select count(distinct coalesce(e.team_id, e.learner_id, e.user_id))::int
              from public.competition_entries e where e.competition_id = c.id),
           (select count(*)::int from public.competition_entries e where e.competition_id = c.id),
           c.two_judges
      from public.competitions c
     where c.official
     order by c.opens_at desc;
end
$$;
revoke all on function public.official_competitions() from public, anon, authenticated;
grant execute on function public.official_competitions() to authenticated;
