-- Competitions CPT-6 (docs/specs/competitions.md §4.5; impact reporting spec §3, §8, §9): competition
-- statistics.
--  * Views: competition_views counts views of a competition's page, leaderboard and results per
--    day, signed-in or public. Like prints, the browser calls the counter signed out, so no account
--    id, cookie or IP address reaches it (the /db/ proxy sends none); the row holds only the day and
--    a number. It shares the counters' per-minute limit.
--  * Impact reporting: build_competition_stats() adds competition measures to stats_daily every
--    night (rebuilt for the last 3 days, then frozen, like the other daily measures), with the same
--    learner splits and the minimum group size in reports.
--  * Organisers: competition_statistics() gives the competition's organisers (and competition
--    managers for official ones) the §4.5 measures for their own competition. Counts of people
--    below the minimum group size show as "fewer than"; no learner, school or adult is named.
--  * Cost: the organiser may enter what the event cost (optional), shown on their statistics page.
--  * The sponsor report gains page views (sponsor reach).

create type public.competition_page as enum ('competition', 'leaderboard', 'results');

create table public.competition_views (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  day date not null default current_date,
  page public.competition_page not null,
  signed_in boolean not null,
  views int not null default 0 check (views >= 0),
  primary key (competition_id, day, page, signed_in)
);
alter table public.competition_views enable row level security;
revoke all on public.competition_views from public, anon, authenticated;

alter table public.competitions
  add column event_cost_zar int check (event_cost_zar between 0 and 10000000);

/**
 * One view of a competition's page, leaderboard or results. Anonymous: the day, the page and
 * whether someone was signed in on that device. Drafts and unknown competitions aren't counted.
 */
create function public.count_competition_view(p_id uuid, p_page text, p_signed_in boolean)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_page is null or p_page not in ('competition', 'leaderboard', 'results') then return false; end if;
  if not exists (select 1 from public.competitions c where c.id = p_id and c.status <> 'draft') then
    return false;
  end if;
  if not public.counter_room() then return false; end if;
  insert into public.competition_views as v (competition_id, page, signed_in, views)
  values (p_id, p_page::public.competition_page, coalesce(p_signed_in, false), 1)
  on conflict (competition_id, day, page, signed_in) do update set views = v.views + 1;
  return true;
end
$$;

-- --- Impact reporting -------------------------------------------------------------------------

/** Every learner who took part in a competition and the day they joined it (team or entry). */
create view public.competition_learners as
  select competition_id, learner_id, min(day) as day
    from (
      select m.competition_id, m.learner_id, t.created_at::date as day
        from public.competition_team_members m
        join public.competition_teams t on t.id = m.team_id
      union all
      select e.competition_id, e.learner_id, e.received_at::date
        from public.competition_entries e where e.learner_id is not null
    ) x
   group by competition_id, learner_id;
revoke all on public.competition_learners from public, anon, authenticated;

create function public.build_competition_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_rows int := 0;
  v_n int;
begin
  delete from public.stats_daily
   where day >= v_from and measure in ('competition_entrants', 'competition_returning',
     'competition_teams', 'competition_attempts', 'competition_runs', 'competition_certificates',
     'competition_appeals', 'competition_judges', 'competition_views');

  -- Entrants (learners) by format, and those who had entered an earlier competition.
  insert into public.stats_daily as s
    (day, measure, kind, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select l.day, m.measure, c.format::text, f.language, f.grade, f.province, f.quintile, f.area,
         f.gender, f.age_band, f.user_type, f.organisation_id, count(*)
    from public.competition_learners l
    join public.competitions c on c.id = l.competition_id
    join public.stats_learner_facts f on f.learner_id = l.learner_id
    cross join lateral (
      select 'competition_entrants' as measure
      union all
      select 'competition_returning' where exists (
        select 1 from public.competition_learners e
          join public.competitions p on p.id = e.competition_id
         where e.learner_id = l.learner_id and e.competition_id <> l.competition_id
           and p.opens_at < c.opens_at)
    ) m
   where l.day >= v_from
   group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Adults entering in their own name (personal entries).
  insert into public.stats_daily as s
    (day, measure, kind, province, gender, age_band, user_type, value)
  select e.day, 'competition_entrants', c.format::text, a.province, a.gender::text, a.age_band,
         'adult', count(*)
    from (select competition_id, user_id, min(received_at::date) as day
            from public.competition_entries where user_id is not null
           group by 1, 2) e
    join public.competitions c on c.id = e.competition_id
    left join public.adults a on a.user_id = e.user_id
   where e.day >= v_from
   group by 1, 3, 4, 5, 6
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Teams, by format, with their school or club.
  insert into public.stats_daily as s
    (day, measure, kind, province, quintile, area, user_type, organisation_id, value)
  select t.created_at::date, 'competition_teams', c.format::text, o.province, o.quintile,
         o.area::text, o.kind::text, case when o.kind in ('school', 'club') then o.id end, count(*)
    from public.competition_teams t
    join public.competitions c on c.id = t.competition_id
    join public.classes k on k.id = t.class_id
    left join public.organisations o on o.id = k.organisation_id
   where t.created_at::date >= v_from
   group by 1, 3, 4, 5, 6, 7, 8
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Simulator attempts, by format and finished or not (item), sent late from a phone that was
  -- offline (more than 10 minutes between the run and its arrival) counted under item "offline".
  insert into public.stats_daily as s
    (day, measure, item, kind, language, grade, province, quintile, area, gender, age_band,
     user_type, organisation_id, value)
  select e.received_at::date, 'competition_attempts',
         case when e.received_at - e.saved_at > interval '10 minutes' then 'offline'
              when e.status = 'done' then 'finished' else 'not-finished' end,
         c.format::text, f.language, f.grade, f.province, f.quintile, f.area, f.gender,
         f.age_band, coalesce(f.user_type, 'adult'), f.organisation_id, count(*)
    from public.competition_entries e
    join public.competitions c on c.id = e.competition_id
    left join public.stats_learner_facts f on f.learner_id = e.learner_id
   where e.received_at::date >= v_from
   group by 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Real-robot runs judged (each run once, whichever judge), by format and outcome.
  insert into public.stats_daily as s (day, measure, item, kind, organisation_id, value)
  select r.day, 'competition_runs', r.outcome, c.format::text,
         case when o.kind in ('school', 'club') then o.id end, count(*)
    from (select competition_id, team_id, run, min(judged_at::date) as day,
                 case when bool_or(rubric is not null) then 'scored'
                      when bool_and(did_not_finish) then 'not-finished' else 'finished' end
                   as outcome
            from public.competition_scores group by 1, 2, 3) r
    join public.competitions c on c.id = r.competition_id
    left join public.organisations o on o.id = c.organisation_id
   where r.day >= v_from
   group by 1, 3, 4, 5
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Certificates printed: place, took part or award (kind).
  insert into public.stats_daily as s
    (day, measure, kind, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select k.issued_on,
         'competition_certificates',
         case when a.award_kind is not null then 'award' when a.place is not null then 'place'
              else 'took_part' end,
         f.language, f.grade, f.province, f.quintile, f.area, f.gender, f.age_band, f.user_type,
         f.organisation_id, count(*)
    from public.certificate_codes k
    join public.competition_awards a on a.id = k.competition_award_id
    left join public.stats_learner_facts f on f.learner_id = a.learner_id
   where k.issued_on >= v_from and k.revoked_at is null
   group by 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Appeals, by outcome (open, upheld, dismissed), on the day lodged.
  insert into public.stats_daily as s (day, measure, kind, organisation_id, value)
  select p.lodged_at::date, 'competition_appeals', coalesce(p.outcome, 'open'),
         case when o.kind in ('school', 'club') then o.id end, count(*)
    from public.competition_appeals p
    join public.competitions c on c.id = p.competition_id
    left join public.organisations o on o.id = c.organisation_id
   where p.lodged_at::date >= v_from
   group by 1, 3, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Judges and volunteers added, head judges or not.
  insert into public.stats_daily as s
    (day, measure, kind, province, gender, age_band, value)
  select j.added_at::date, 'competition_judges', case when j.head then 'head' else 'judge' end,
         a.province, a.gender::text, a.age_band, count(*)
    from public.competition_judges j
    left join public.adults a on a.user_id = j.user_id
   where j.added_at::date >= v_from
   group by 1, 3, 4, 5, 6
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Page views: the page (kind) and signed-in or public (item).
  insert into public.stats_daily as s (day, measure, item, kind, organisation_id, value)
  select v.day, 'competition_views', case when v.signed_in then 'signed-in' else 'public' end,
         v.page::text, case when o.kind in ('school', 'club') then o.id end, sum(v.views)
    from public.competition_views v
    join public.competitions c on c.id = v.competition_id
    left join public.organisations o on o.id = c.organisation_id
   where v.day >= v_from
   group by 1, 3, 4, 5
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Outcomes: learners who started a lesson they hadn't done within 60 days after a competition
  -- closed, counted on the closing day (rebuilt while the 60 days run).
  delete from public.stats_daily
   where measure = 'competition_learning_after' and day >= current_date - 62;
  insert into public.stats_daily as s
    (day, measure, kind, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select c.closes_at::date, 'competition_learning_after', c.format::text, f.language, f.grade,
         f.province, f.quintile, f.area, f.gender, f.age_band, f.user_type, f.organisation_id,
         count(*)
    from public.competition_learners l
    join public.competitions c on c.id = l.competition_id
    join public.stats_learner_facts f on f.learner_id = l.learner_id
   where c.closes_at::date >= current_date - 62 and c.closes_at < now() and c.status = 'open'
     and exists (
       select 1 from public.sheet_records r
        where r.learner_id = l.learner_id and r.revoked_at is null
          and r.received_at > c.closes_at and r.received_at <= c.closes_at + interval '60 days'
          and not exists (
            select 1 from public.sheet_records b
             where b.learner_id = l.learner_id and b.lesson_id = r.lesson_id
               and b.received_at <= c.closes_at))
   group by 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end
$$;

create or replace function public.build_stats() returns int
language sql security definer
set search_path = ''
as $$
  select public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats() + public.build_competition_stats()
$$;

-- --- The organiser's statistics page --------------------------------------------------------------

/**
 * Counts in a json object keyed by the group's name, small ones hidden (null): any below the
 * minimum group size, plus the next smallest when only one would be hidden (so it can't be worked
 * out from the total), as in stats_cells.
 */
create function public.report_counts(p_rows jsonb) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with v as (
    select key, value::bigint as n, (select min_group from public.report_settings) as least
      from jsonb_each_text(coalesce(p_rows, '{}'::jsonb))
  ), r as (
    select key, n, n < least as small, row_number() over (order by n, key) as rank,
           count(*) filter (where n < least) over () as smalls
      from v
  )
  select coalesce(jsonb_object_agg(key,
           case when small or (smalls = 1 and rank = 2) then null else n end), '{}'::jsonb)
    from r
$$;

/**
 * A competition's statistics (§4.5) for its organisers, or competition managers for an official
 * one. People are counted, never named; groups of people below the minimum group size are null.
 */
create function public.competition_statistics(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v jsonb;
begin
  select * into c from public.competitions where id = p_id;
  if not found or not public.confirms_results(p_id) then
    raise exception 'only the organiser can see these statistics' using errcode = '42501';
  end if;
  with learners as (
    select l.learner_id, f.grade, f.gender, f.province, f.quintile, f.area, f.organisation_id,
           exists (select 1 from public.competition_learners e
                     join public.competitions p on p.id = e.competition_id
                    where e.learner_id = l.learner_id and e.competition_id <> p_id
                      and p.opens_at < c.opens_at) as came_back
      from public.competition_learners l
      left join public.stats_learner_facts f on f.learner_id = l.learner_id
     where l.competition_id = p_id
  ),
  entries as (select * from public.competition_entries where competition_id = p_id),
  runs as (
    select team_id, run, bool_and(did_not_finish) as dnf, bool_or(rubric is not null) as scored,
           min(received_at - judged_at) as delay
      from public.competition_scores where competition_id = p_id group by 1, 2
  )
  select jsonb_build_object(
    'min_group', (select r.min_group from public.report_settings r),
    'format', c.format,
    'cost_zar', c.event_cost_zar,
    'participation', jsonb_build_object(
      'learners', (select count(*) from learners),
      'adults', (select count(distinct user_id) from entries where user_id is not null),
      'teams', (select count(*) from public.competition_teams where competition_id = p_id),
      'classes', (select count(distinct class_id) from public.competition_teams
                   where competition_id = p_id),
      'schools', (select count(distinct organisation_id) from learners),
      'teachers', (select count(distinct created_by) from public.competition_teams
                    where competition_id = p_id),
      'first_time', public.report_count((select count(*) from learners where not came_back)),
      'returning', public.report_count((select count(*) from learners where came_back))
    ),
    'who', jsonb_build_object(
      'grade', public.report_counts((select jsonb_object_agg(coalesce(grade::text, 'unknown'), n)
                 from (select grade, count(*) n from learners group by 1) g)),
      'gender', public.report_counts((select jsonb_object_agg(coalesce(gender, 'unknown'), n)
                 from (select gender, count(*) n from learners group by 1) g)),
      'province', public.report_counts((select jsonb_object_agg(coalesce(province, 'unknown'), n)
                 from (select province, count(*) n from learners group by 1) g)),
      'quintile', public.report_counts((select jsonb_object_agg(coalesce(quintile::text, 'unknown'), n)
                 from (select quintile, count(*) n from learners group by 1) g)),
      'area', public.report_counts((select jsonb_object_agg(coalesce(area, 'unknown'), n)
                 from (select area, count(*) n from learners group by 1) g))
    ),
    'activity', jsonb_build_object(
      'attempts', (select count(*) from entries),
      'finished', (select count(*) from entries where status = 'done'),
      'offline', (select count(*) from entries where received_at - saved_at > interval '10 minutes')
                 + (select count(*) from runs where delay > interval '10 minutes'),
      'runs', (select count(*) from runs),
      'runs_finished', (select count(*) from runs where not dnf and not scored),
      'first_entry_hours', (select round(extract(epoch from min(received_at) - c.opens_at) / 3600)
                              from entries)
    ),
    'results', jsonb_build_object(
      'times', (select jsonb_object_agg(b, n) from (
                  select case when time_ms < 30000 then 'under_half'
                              when time_ms < 60000 then 'under_one'
                              when time_ms < 120000 then 'under_two' else 'over_two' end as b,
                         count(*) n
                    from (select time_ms from entries where status = 'done'
                          union all
                          select s.time_ms + 5000 * s.penalties from public.competition_scores s
                           where s.competition_id = p_id and not s.did_not_finish
                             and s.time_ms is not null) t
                   group by 1) x)
    ),
    'judging', jsonb_build_object(
      'judges', (select count(*) from public.competition_judges where competition_id = p_id),
      'scores', (select count(*) from public.competition_scores where competition_id = p_id),
      'appeals', (select count(*) from public.competition_appeals where competition_id = p_id),
      'upheld', (select count(*) from public.competition_appeals
                  where competition_id = p_id and outcome = 'upheld'),
      'results_hours', case when c.results_confirmed_at is not null
                         then round(extract(epoch from c.results_confirmed_at - c.closes_at) / 3600) end
    ),
    'views', jsonb_build_object(
      'competition', (select coalesce(sum(views), 0) from public.competition_views
                       where competition_id = p_id and page = 'competition'),
      'leaderboard', (select coalesce(sum(views), 0) from public.competition_views
                       where competition_id = p_id and page = 'leaderboard'),
      'results', (select coalesce(sum(views), 0) from public.competition_views
                   where competition_id = p_id and page = 'results'),
      'signed_in', (select coalesce(sum(views), 0) from public.competition_views
                     where competition_id = p_id and signed_in),
      'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'views', n) order by day), '[]')
                   from (select day, sum(views) n from public.competition_views
                          where competition_id = p_id group by 1) d)
    ),
    'outcomes', jsonb_build_object(
      'certificates', (select count(*) from public.certificate_codes k
                         join public.competition_awards a on a.id = k.competition_award_id
                        where a.competition_id = p_id and k.revoked_at is null),
      'learning_after', public.report_count((
        select count(*) from learners l
         where c.closes_at < now() and exists (
           select 1 from public.sheet_records r
            where r.learner_id = l.learner_id and r.revoked_at is null
              and r.received_at > c.closes_at and r.received_at <= c.closes_at + interval '60 days'
              and not exists (select 1 from public.sheet_records b
                               where b.learner_id = l.learner_id and b.lesson_id = r.lesson_id
                                 and b.received_at <= c.closes_at))))
    )
  ) into v;
  return v;
end
$$;

/** The organiser enters what the event cost in rand (optional; null clears it). Audited. */
create function public.set_competition_cost(p_id uuid, p_rand int) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before int;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser can do this' using errcode = '42501';
  end if;
  if p_rand is not null and (p_rand < 0 or p_rand > 10000000) then
    raise exception 'enter a cost from R0 to R10 000 000' using errcode = '22023';
  end if;
  select event_cost_zar into v_before from public.competitions where id = p_id;
  update public.competitions set event_cost_zar = p_rand where id = p_id;
  perform public.write_audit('competitions.cost', 'competition:' || p_id,
    jsonb_build_object('rand', v_before), jsonb_build_object('rand', p_rand), null);
end
$$;

-- --- Sponsor reach: views in the sponsor report ---------------------------------------------------

drop function public.sponsor_report(uuid);
create function public.sponsor_report(p_id uuid)
returns table (competition text, sponsor text, closes_at timestamptz, min_group int,
               entrants bigint, schools bigint, no_fee bigint, certificates bigint,
               prizes bigint, handed_over bigint, provinces jsonb, views bigint)
language plpgsql stable security definer
set search_path = ''
as $$
declare c public.competitions;
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  if not found or not c.official or c.sponsor_id is null then
    raise exception 'only sponsored official competitions have a sponsor report' using errcode = '22023';
  end if;
  if c.results_confirmed_at is null then
    raise exception 'the report is ready once the results are confirmed' using errcode = '22023';
  end if;
  perform public.write_audit('competitions.sponsor_report', 'competition:' || p_id, null, null, null);
  return query
    with entrants as (
      select a.id as award, a.learner_id, s.organisation_id, s.province, s.quintile
        from public.competition_awards a
        left join lateral public.learner_school(a.learner_id) s on true
       where a.competition_id = p_id and a.revoked_at is null and a.award_kind is null
    ),
    by_province as (
      select coalesce(e.province, 'unknown') as province, count(distinct e.learner_id) as n
        from entrants e group by 1
    )
    select c.name, (select s.name from public.sponsors s where s.id = c.sponsor_id), c.closes_at,
           (select r.min_group from public.report_settings r),
           public.report_count((select count(distinct learner_id) from entrants)),
           public.report_count((select count(distinct organisation_id) from entrants)),
           public.report_count((select count(distinct learner_id) from entrants
                                 where quintile between 1 and 3)),
           public.report_count((select count(*) from public.certificate_codes k
                                 join public.competition_awards a on a.id = k.competition_award_id
                                where a.competition_id = p_id)),
           (select count(*) from public.competition_prizes p where p.competition_id = p_id),
           (select count(*) from public.prize_handovers h
              join public.competition_prizes p on p.id = h.prize_id where p.competition_id = p_id),
           coalesce((select jsonb_object_agg(b.province, public.report_count(b.n))
                       from by_province b), '{}'::jsonb),
           (select coalesce(sum(v.views), 0)::bigint from public.competition_views v
             where v.competition_id = p_id);
end $$;

-- --- Who may call what ----------------------------------------------------------------------------

revoke all on function public.count_competition_view(uuid, text, boolean),
  public.build_competition_stats(), public.build_stats(), public.report_counts(jsonb),
  public.competition_statistics(uuid), public.set_competition_cost(uuid, int),
  public.sponsor_report(uuid)
from public, anon, authenticated;
grant execute on function public.count_competition_view(uuid, text, boolean) to anon, authenticated;
grant execute on function public.competition_statistics(uuid), public.set_competition_cost(uuid, int),
  public.sponsor_report(uuid) to authenticated;
grant execute on function public.build_stats(), public.build_competition_stats() to service_role;
