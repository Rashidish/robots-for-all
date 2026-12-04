-- Competitions CPT-4 (docs/specs/competitions.md §4.3, CP-7 to CP-10): real-robot events.
--
-- Judges score runs on their phones at the venue (offline; the scores are sent when there is a
-- connection): a timed run (time plus penalties, 5 seconds each, or did not finish) or a showcase
-- (four criteria scored 0 to 5). Each score carries an id made on the phone, so sending twice
-- saves once; a judge can correct their own score for a run. Every entrant in a real-robot event
-- is a team (of one learner or more) made by their teacher or coach (CPT-3 teams).
--
-- Who judges: the competition's organisers, a competition manager for official events, and the
-- staff an organiser adds as judges from their own school or club. Organisers and judges they
-- mark as head judge are head judges.
--
-- Two judges (CP-8): when a competition asks for two judges (official events always do), each run
-- is the average of its judges' scores; a run with one judge, or two that differ by more than 10%
-- of the time or 3 showcase points, is flagged for the head judge. A head judge's own score for a
-- run is final. Flagged runs show on the leaderboard as provisional, with a flag.

alter table public.competitions
  add column two_judges boolean not null default false;
update public.competitions set two_judges = true where official;

/** Official competitions always have two judges per run. */
create function public.official_two_judges() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.two_judges := new.two_judges or new.official;
  return new;
end
$$;
create trigger competitions_official_two_judges before insert or update on public.competitions
  for each row execute function public.official_two_judges();

create table public.competition_judges (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  head boolean not null default false,
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (competition_id, user_id)
);

create table public.competition_scores (
  -- Made on the judge's phone: sending the same score twice saves it once.
  id uuid primary key,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  team_id uuid not null references public.competition_teams (id) on delete cascade,
  judge_id uuid not null references auth.users (id) on delete cascade,
  head boolean not null default false,
  run smallint not null check (run between 1 and 10),
  -- Timed: the run's time and penalties (5 s each); did_not_finish when it didn't.
  time_ms int check (time_ms between 0 and 3600000),
  penalties smallint not null default 0 check (penalties between 0 and 50),
  did_not_finish boolean not null default false,
  -- Showcase: works, design, explain, teamwork, each 0 to 5.
  rubric jsonb,
  judged_at timestamptz not null,
  received_at timestamptz not null default now(),
  unique (team_id, run, judge_id)
);
create index competition_scores_competition on public.competition_scores (competition_id);

alter table public.competition_judges enable row level security;
alter table public.competition_scores enable row level security;
revoke all on public.competition_judges, public.competition_scores
  from public, anon, authenticated;

/** May the signed-in adult judge this competition? */
create function public.can_judge(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.organises_competition(p_id)
      or exists (select 1 from public.competitions c
                  where c.id = p_id and c.official and public.has_role('competition_manager'))
      or exists (select 1 from public.competition_judges j
                  where j.competition_id = p_id and j.user_id = public.current_adult())
$$;

/** Is the signed-in adult a head judge here (an organiser, or a judge marked head)? */
create function public.is_head_judge(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.organises_competition(p_id)
      or exists (select 1 from public.competitions c
                  where c.id = p_id and c.official and public.has_role('competition_manager'))
      or exists (select 1 from public.competition_judges j
                  where j.competition_id = p_id and j.user_id = public.current_adult() and j.head)
$$;

/** A showcase rubric's points (0 to 20), or null when it isn't a whole, valid rubric. */
create function public.rubric_points(p_rubric jsonb) returns int
language sql immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_rubric) = 'object'
     and (select count(*) from jsonb_object_keys(p_rubric)) = 4
     and (select bool_and(k in ('works', 'design', 'explain', 'teamwork')
                          and jsonb_typeof(p_rubric -> k) = 'number'
                          and (p_rubric ->> k)::numeric in (0, 1, 2, 3, 4, 5))
            from jsonb_object_keys(p_rubric) k)
    then (select sum((p_rubric ->> k)::int)::int from jsonb_object_keys(p_rubric) k)
  end
$$;

/**
 * A judge sends scores (a batch kept on their phone). Each is checked: a team in this
 * competition, a real-robot format, judged inside the window (on the phone's clock, checked
 * against the server's) and a whole score. Returns how many were saved or corrected.
 */
create function public.save_judge_scores(p_scores jsonb) returns int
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
    if c.format not in ('robot_timed', 'robot_showcase') or c.status <> 'open' then
      raise exception 'this competition has no judged runs' using errcode = '22023';
    end if;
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
    begin
      insert into public.competition_scores as x
        (id, competition_id, team_id, judge_id, head, run, time_ms, penalties, did_not_finish,
         rubric, judged_at)
      values (
        (s ->> 'id')::uuid, c.id, v_team, public.current_adult(), v_head,
        coalesce((s ->> 'run')::smallint, 1),
        case when c.format = 'robot_timed' then (s ->> 'time_ms')::int end,
        case when c.format = 'robot_timed' then coalesce((s ->> 'penalties')::smallint, 0) else 0 end,
        c.format = 'robot_timed' and coalesce((s ->> 'did_not_finish')::boolean, false),
        case when c.format = 'robot_showcase' then s -> 'rubric' end,
        v_at)
      on conflict (team_id, run, judge_id) do update
        set time_ms = excluded.time_ms, penalties = excluded.penalties,
            did_not_finish = excluded.did_not_finish, rubric = excluded.rubric,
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

/**
 * Each team's judged runs: the head judge's score if there is one, else the judges' average;
 * flagged when two judges are needed and there is one, or they differ too much (CP-8).
 * Timed runs are ranked by time with penalties; showcase runs by points.
 */
create function public.judged_runs(p_id uuid)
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
         not r.decided and (select two_judges from c) and (
           r.judges < 2 or r.dnf_split or coalesce(r.point_gap, 0) > 3
           or coalesce(r.ms_gap > 0.1 * r.ms_mean, false))
    from runs r
$$;

/** The judge app's competition: the format, the teams (names and members' nicknames). */
create function public.judge_competition(p_id uuid)
returns table (id uuid, name text, format public.competition_format, opens_at timestamptz,
  closes_at timestamptz, two_judges boolean, head boolean, teams jsonb)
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
                                   where m.team_id = t.id))
                    order by t.name)
               from public.competition_teams t
               join public.classes k on k.id = t.class_id
              where t.competition_id = p_id), '[]'::jsonb)
      from public.competitions c
     where c.id = p_id;
end
$$;

/** Competitions the signed-in adult judges (for the Judging list). */
create function public.competitions_to_judge()
returns table (id uuid, name text, format public.competition_format, opens_at timestamptz,
  closes_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.name, c.format, c.opens_at, c.closes_at
    from public.competitions c
   where c.format in ('robot_timed', 'robot_showcase') and c.status = 'open'
     and c.closes_at + public.competition_grace() > now()
     and public.can_judge(c.id)
   order by c.opens_at
   limit 50
$$;

/** For head judges: every judge's score for every run, with the result and its flag. */
create function public.judge_scores_list(p_id uuid)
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
           s.did_not_finish, public.rubric_points(s.rubric), r.time_ms, r.score, r.flagged
      from public.competition_scores s
      join public.competition_teams t on t.id = s.team_id
      left join public.adults a on a.user_id = s.judge_id
      left join public.judged_runs(p_id) r on r.team_id = s.team_id and r.run = s.run
     where s.competition_id = p_id
     order by t.name, s.run, s.head desc, a.display_name;
end
$$;

/** Staff an organiser can add as judges: their school or club's staff, with who judges now. */
create function public.competition_judge_choices(p_id uuid)
returns table (user_id uuid, display_name text, judge boolean, head boolean)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_org uuid;
begin
  if not public.organises_competition(p_id) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  select coalesce(c.organisation_id, k.organisation_id) into v_org
    from public.competitions c left join public.classes k on k.id = c.class_id
   where c.id = p_id;
  return query
    select s.user_id, coalesce(a.display_name, '—'), j.user_id is not null, coalesce(j.head, false)
      from public.organisation_staff s
      left join public.adults a on a.user_id = s.user_id
      left join public.competition_judges j
        on j.competition_id = p_id and j.user_id = s.user_id
     where s.organisation_id = v_org
     order by a.display_name;
end
$$;

/** An organiser adds or removes a judge (staff of their school or club), or makes them head. */
create function public.set_competition_judge(p_id uuid, p_user uuid, p_on boolean, p_head boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.competition_judge_choices(p_id) x where x.user_id = p_user)
  then
    raise exception 'judges come from your school or club''s staff' using errcode = '22023';
  end if;
  if coalesce(p_on, false) then
    insert into public.competition_judges (competition_id, user_id, head, added_by)
    values (p_id, p_user, coalesce(p_head, false), public.current_adult())
    on conflict (competition_id, user_id) do update set head = excluded.head;
  else
    delete from public.competition_judges where competition_id = p_id and user_id = p_user;
  end if;
  perform public.write_audit('competitions.judge_' || case when p_on then 'set' else 'removed' end,
    'competition:' || p_id, null,
    jsonb_build_object('user', p_user, 'head', coalesce(p_head, false)), null);
end
$$;

/** An organiser asks for two judges per run (official events always have two). */
create function public.set_competition_two_judges(p_id uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.organises_competition(p_id) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  update public.competitions set two_judges = coalesce(p_on, false) where id = p_id;
end
$$;

/**
 * A teacher or coach makes (p_team null) or changes a team from one of their classes: a name and
 * its members (as many as the competition's team size allows). Until the window closes.
 */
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
  -- formats (CPT-4): every entrant is a team, of one learner or more, so judges can pick it.
  v_min := case when c.format in ('robot_timed', 'robot_showcase') then c.team_min
                else greatest(c.team_min, 2) end;
  if c.team_max < 2 and c.format not in ('robot_timed', 'robot_showcase') then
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

/** Competitions the caller's classes may enter in teams, for the teams screen. */
drop function public.team_competitions();
create function public.team_competitions()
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
          or c.format in ('robot_timed', 'robot_showcase'))
     and public.is_class_staff(k.id)
     and public.class_may_enter(c.id, k.id)
     and public.can_see_competition(c.id)
   order by c.closes_at, k.name
   limit 100
$$;

-- The leaderboard now takes judged runs too (its columns change, so it is made again).
drop function public.competition_leaderboard(uuid);
/**
 * A competition's leaderboard (CPT-3; CPT-4 adds judged real-robot runs and a flag for runs waiting
 * for the head judge): the best entry per entrant, placed within its bracket. Names:
 * a team's name (or null while it waits for a moderator), a learner's nickname (or null when a
 * parent hid it and the leaderboard is wide), never an adult's. `kind` says which, so the page
 * can write "Learner from <school>" or "an adult from <school>".
 */
create function public.competition_leaderboard(p_id uuid)
returns table (bracket text, no_fee boolean, place int, kind text, name text, organisation text,
  province text, status text, score int, time_ms int, mine boolean, provisional boolean,
  flagged boolean)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c public.competitions;
  v_wide boolean;
begin
  if not public.can_see_leaderboard(p_id) then
    raise exception 'this leaderboard isn''t shown to you' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  v_wide := c.official or c.visibility in ('users', 'public');
  return query
  with results as (
    -- Simulator entries (CPT-2) and judged real-robot runs (CPT-4).
    select e.team_id, e.learner_id, e.user_id, e.status, e.score, e.time_ms, e.saved_at,
           false as flagged
      from public.competition_entries e
     where e.competition_id = p_id
    union all
    select r.team_id, null::uuid, null::uuid, r.status, r.score, r.time_ms, r.judged_at, r.flagged
      from public.judged_runs(p_id) r
  ), ranked as (
    select e.*,
           row_number() over (
             partition by coalesce(e.team_id::text, e.learner_id::text, e.user_id::text)
             order by (e.status = 'done') desc, e.score desc nulls last, e.time_ms, e.saved_at
           ) as n
      from results e
  ), best as (
    select r.*,
           case when r.team_id is not null then 'team'
                when r.learner_id is not null then 'learner' else 'adult' end as kind,
           coalesce(
             (select s.name from public.competition_teams t
                cross join lateral public.learner_school(
                  (select m.learner_id from public.competition_team_members m
                    where m.team_id = t.id limit 1)) s
               where t.id = r.team_id),
             (select s.name from public.learner_school(r.learner_id) s),
             (select o.name from public.organisation_staff st
                join public.organisations o on o.id = st.organisation_id
               where st.user_id = r.user_id and o.kind in ('school', 'club') limit 1)
           ) as org_name,
           coalesce(
             (select s.province from public.competition_teams t
                cross join lateral public.learner_school(
                  (select m.learner_id from public.competition_team_members m
                    where m.team_id = t.id limit 1)) s
               where t.id = r.team_id),
             (select s.province from public.learner_school(r.learner_id) s)
           ) as org_province,
           coalesce(
             (select s.quintile from public.competition_teams t
                cross join lateral public.learner_school(
                  (select m.learner_id from public.competition_team_members m
                    where m.team_id = t.id limit 1)) s
               where t.id = r.team_id),
             (select s.quintile from public.learner_school(r.learner_id) s)
           ) as org_quintile,
           case
             when r.team_id is not null then
               (select public.grade_bracket(max(l.grade)) from public.competition_team_members m
                  join public.learners l on l.id = m.learner_id where m.team_id = r.team_id)
             when r.learner_id is not null then
               (select public.grade_bracket(l.grade) from public.learners l where l.id = r.learner_id)
             when exists (select 1 from public.organisation_staff st where st.user_id = r.user_id)
               then 'teachers'
             else 'adults'
           end as bracket,
           case
             when r.team_id is not null then
               (select case when t.needs_check then null else t.name end
                  from public.competition_teams t where t.id = r.team_id)
             when r.learner_id is not null then
               (select case when v_wide and l.leaderboard_hidden then null else l.nickname end
                  from public.learners l where l.id = r.learner_id)
             else null
           end as shown_name,
           (r.learner_id = public.current_learner()
            or r.team_id = public.my_competition_team(p_id)
            or (public.current_learner() is null and r.user_id = public.current_adult()))
             as is_mine
      from ranked r
     where r.n = 1
  )
  select b.bracket, coalesce(b.org_quintile <= 3, false),
         (row_number() over (
            partition by b.bracket
            order by (b.status = 'done') desc, b.score desc nulls last, b.time_ms, b.saved_at
          ))::int,
         b.kind, b.shown_name, b.org_name, b.org_province, b.status, b.score, b.time_ms,
         coalesce(b.is_mine, false), c.results_confirmed_at is null, b.flagged
    from best b
   order by b.bracket, 3
   limit 500;
end
$$;

revoke all on function public.can_judge(uuid), public.is_head_judge(uuid),
  public.rubric_points(jsonb), public.save_judge_scores(jsonb), public.judged_runs(uuid),
  public.judge_competition(uuid), public.competitions_to_judge(), public.judge_scores_list(uuid),
  public.competition_judge_choices(uuid), public.set_competition_judge(uuid, uuid, boolean, boolean),
  public.set_competition_two_judges(uuid, boolean), public.competition_leaderboard(uuid),
  public.team_competitions(), public.official_two_judges()
  from public, anon;
grant execute on function public.competition_leaderboard(uuid) to anon, authenticated;
grant execute on function public.save_judge_scores(jsonb), public.judge_competition(uuid),
  public.competitions_to_judge(), public.judge_scores_list(uuid),
  public.competition_judge_choices(uuid), public.set_competition_judge(uuid, uuid, boolean, boolean),
  public.set_competition_two_judges(uuid, boolean), public.team_competitions()
  to authenticated;
