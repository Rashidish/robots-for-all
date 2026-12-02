-- Impact reporting IR-3 (docs/specs/impact-reporting.md §8, §9; ADR-0020): aggregates only.
--  * stats_daily holds counts by measure, day and split keys, never an account id. Built every
--    night by build_stats() (the certificate service's daily job, as the service role).
--  * Raw print events are rolled in and deleted on every run (kept at most 2 days, §8).
--  * Daily measures from records are rebuilt for the last 3 days, then frozen, so a deleted
--    account doesn't rewrite history. People counted once per month (active learners, adults
--    seen) use the month's first day; snapshots (enrolled learners, organisations) use their day.
--  * Reports read only through stats_cells(), for the new "reports" role (and owners): it groups
--    by the chosen splits and suppresses any cell under 10, plus the next smallest when only one
--    would be hidden (so it can't be worked out from the total), and logs each run in the audit log.

alter type public.admin_role add value if not exists 'reports';

create table public.stats_daily (
  id bigint generated always as identity primary key,
  -- The day; the month's first day for monthly measures.
  day date not null,
  measure text not null check (measure ~ '^[a-z_]+$'),
  -- A lesson, Junior mission, badge or CAPS code: not a person.
  item text check (item is null or item ~ '^[A-Za-z0-9][A-Za-z0-9.-]{0,59}$'),
  kind text check (kind is null or kind ~ '^[a-z_]+$'),
  language text check (language is null or language ~ '^[a-z]{2,3}$'),
  grade smallint check (grade between 0 and 12),
  province text,
  quintile smallint check (quintile between 1 and 5),
  area text,
  gender text check (gender in ('female', 'male')),
  age_band text,
  user_type text check (user_type is null or user_type ~ '^[a-z]+$'),
  value bigint not null check (value >= 0),
  constraint stats_daily_cell unique nulls not distinct
    (day, measure, item, kind, language, grade, province, quintile, area, gender, age_band, user_type)
);
create index stats_daily_measure on public.stats_daily (measure, day);
alter table public.stats_daily enable row level security;
revoke all on public.stats_daily from public, anon, authenticated;

/** The age band a school grade gives (spec §5.1): Grade R 5–6 … Grade 10–12 16–17. */
create function public.band_from_grade(p_grade int) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_grade = 0 then '5-6'
    when p_grade between 1 and 3 then '7-9'
    when p_grade between 4 and 6 then '10-12'
    when p_grade between 7 and 9 then '13-15'
    when p_grade between 10 and 12 then '16-17'
  end
$$;

/**
 * One row per learner with only what reports split by: no nickname, no id leaves build_stats.
 * A learner in several classes counts once, under a school first, then a club, then a family.
 */
create view public.stats_learner_facts as
  select distinct on (l.id)
    l.id as learner_id, l.grade, l.language, l.gender::text as gender,
    coalesce(l.age_band,
      case when l.self_user_id is null then public.band_from_grade(l.grade) else a.age_band end)
      as age_band,
    case when l.self_user_id is not null then 'personal' else o.kind::text end as user_type,
    coalesce(o.province, g.province, a.province) as province,
    o.quintile, o.area::text as area
  from public.learners l
  left join public.class_learners cl on cl.learner_id = l.id
  left join public.classes c on c.id = cl.class_id
  left join public.organisations o on o.id = c.organisation_id
  left join lateral (
    select min(ad.province) as province from public.learner_guardians lg
      join public.adults ad on ad.user_id = lg.user_id where lg.learner_id = l.id
  ) g on true
  left join public.adults a on a.user_id = l.self_user_id
  order by l.id,
    case o.kind::text when 'school' then 1 when 'club' then 2 when 'family' then 3 else 4 end;
revoke all on public.stats_learner_facts from public, anon, authenticated;

/** Rebuilds the counts (see the header). Service role only; returns rows written. */
create function public.build_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_month date := date_trunc('month', current_date)::date;
  v_last_month date := (date_trunc('month', current_date) - interval '1 month')::date;
  v_rows int := 0;
  v_n int;
begin
  -- Prints: roll every raw event in, then it is gone.
  with gone as (delete from public.print_events returning day, item, kind, language, who)
  insert into public.stats_daily as s (day, measure, item, kind, language, user_type, value)
  select day, 'prints', item, kind::text, language, who, count(*) from gone
   group by day, item, kind, language, who
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- "I taught this": rebuilt in full (the counts themselves are kept).
  delete from public.stats_daily where measure in ('lessons_taught', 'taught_learners');
  create temporary table taught_cells on commit drop as
  select t.taught_on as day, t.lesson_id as item, t.grade, t.province,
         case when not t.signed_in then 'anonymous'
              when exists (select 1 from public.adult_kinds k
                            where k.user_id = t.adult_id and k.kind = 'teacher') then 'teacher'
              else 'coach' end as user_type,
         t.learners, coalesce(t.girls, 0) as girls, coalesce(t.boys, 0) as boys
    from public.taught_counts t;
  insert into public.stats_daily (day, measure, item, grade, province, user_type, value)
  select day, 'lessons_taught', item, grade, province, user_type, count(*) from taught_cells
   group by day, item, grade, province, user_type;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  insert into public.stats_daily as s (day, measure, item, grade, province, user_type, gender, value)
  select day, 'taught_learners', item, grade, province, user_type, g.gender, sum(g.n)
    from taught_cells,
         lateral (values ('female', girls), ('male', boys), (null, learners - girls - boys)) g(gender, n)
   where g.n > 0
   group by day, item, grade, province, user_type, g.gender
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Records of the last 3 days, by the learner's splits (older days stay as they were).
  delete from public.stats_daily
   where day >= v_from and measure in ('answer_sheets_returned', 'badges_awarded', 'teacher_observations');
  insert into public.stats_daily
    (day, measure, item, language, grade, province, quintile, area, gender, age_band, user_type, value)
  select r.day, r.measure, r.item, f.language, f.grade, f.province, f.quintile, f.area, f.gender,
         f.age_band, f.user_type, count(*)
    from (
      select received_at::date as day, 'answer_sheets_returned' as measure, lesson_id as item, learner_id
        from public.sheet_records where revoked_at is null and received_at::date >= v_from
      union all
      select awarded_at::date, 'badges_awarded', badge_id, learner_id
        from public.badge_awards where revoked_at is null and awarded_at::date >= v_from
      union all
      select observed_on, 'teacher_observations', code, learner_id
        from public.junior_observations where seen and observed_on >= v_from
    ) r
    join public.stats_learner_facts f on f.learner_id = r.learner_id
   group by r.day, r.measure, r.item, f.language, f.grade, f.province, f.quintile, f.area,
            f.gender, f.age_band, f.user_type;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Active learners, once each per month (this month and last).
  delete from public.stats_daily where measure = 'active_learners' and day >= v_last_month;
  insert into public.stats_daily
    (day, measure, language, grade, province, quintile, area, gender, age_band, user_type, value)
  select a.month, 'active_learners', f.language, f.grade, f.province, f.quintile, f.area, f.gender,
         f.age_band, f.user_type, count(distinct a.learner_id)
    from (
      select date_trunc('month', recorded_at)::date as month, learner_id from public.sheet_records
       where revoked_at is null and recorded_at >= v_last_month
      union
      select date_trunc('month', observed_on)::date, learner_id from public.junior_observations
       where observed_on >= v_last_month
      union
      select date_trunc('month', awarded_at)::date, learner_id from public.badge_awards
       where revoked_at is null and awarded_at >= v_last_month
    ) a
    join public.stats_learner_facts f on f.learner_id = a.learner_id
   group by a.month, f.language, f.grade, f.province, f.quintile, f.area, f.gender, f.age_band,
            f.user_type;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Adults seen this month, by kind (an adult who is a teacher and a parent counts in each).
  delete from public.stats_daily where measure = 'adults_active' and day = v_month;
  insert into public.stats_daily (day, measure, kind, province, gender, age_band, value)
  select v_month, 'adults_active', k.kind, a.province, a.gender::text, a.age_band, count(distinct a.user_id)
    from public.adults a
    join (select distinct user_id, kind from public.adult_kinds) k on k.user_id = a.user_id
   where a.last_seen_at >= v_month
   group by k.kind, a.province, a.gender, a.age_band;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Today's snapshot: learners enrolled, and schools, clubs and family groups with a learner.
  delete from public.stats_daily
   where day = current_date and measure in ('learners_enrolled', 'organisations');
  insert into public.stats_daily
    (day, measure, language, grade, province, quintile, area, gender, age_band, user_type, value)
  select current_date, 'learners_enrolled', f.language, f.grade, f.province, f.quintile, f.area,
         f.gender, f.age_band, f.user_type, count(*)
    from public.stats_learner_facts f
   group by f.language, f.grade, f.province, f.quintile, f.area, f.gender, f.age_band, f.user_type;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  insert into public.stats_daily (day, measure, kind, province, quintile, area, value)
  select current_date, 'organisations', o.kind::text, o.province, o.quintile, o.area::text, count(*)
    from public.organisations o
   where exists (select 1 from public.classes c join public.class_learners cl on cl.class_id = c.id
                  where c.organisation_id = o.id)
   group by o.kind, o.province, o.quintile, o.area;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end
$$;

/**
 * A report's cells: one measure, a period and the splits to group by (none: one total). Each cell
 * under 10 is hidden (value null), and when only one would be, the next smallest too. Monthly
 * measures need one whole month; snapshots use the last day in the period. Logged in the audit log.
 */
create function public.stats_cells(p_measure text, p_from date, p_to date, p_splits text[] default '{}')
returns table (cell jsonb, value bigint, suppressed boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_allowed text[] := array['item', 'kind', 'language', 'grade', 'province', 'quintile', 'area',
                            'gender', 'age_band', 'user_type'];
  v_split text;
  v_cols text := '';
  v_cell text := '''{}''::jsonb';
  v_from date := p_from;
  v_to date := p_to;
begin
  if not (public.has_role('reports') or public.has_role('owner')) then
    raise exception 'reports need the reports role' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'choose a period' using errcode = '22023';
  end if;
  foreach v_split in array coalesce(p_splits, '{}') loop
    if not v_split = any (v_allowed) then
      raise exception 'not a split: %', v_split using errcode = '22023';
    end if;
    v_cols := v_cols || format(', %I', v_split);
    v_cell := v_cell || format(' || jsonb_build_object(%L, %I)', v_split, v_split);
  end loop;
  if p_measure in ('active_learners', 'adults_active') then
    if p_from <> date_trunc('month', p_from)::date or p_to >= (p_from + interval '1 month')::date then
      raise exception 'people are counted per month: choose one whole month' using errcode = '22023';
    end if;
  elsif p_measure in ('learners_enrolled', 'organisations') then
    select max(s.day) into v_from from public.stats_daily s
     where s.measure = p_measure and s.day between p_from and p_to;
    v_to := v_from;
  end if;

  insert into public.audit_log (user_id, action, target, after)
  values (auth.uid(), 'reports.run', p_measure,
          jsonb_build_object('from', p_from, 'to', p_to, 'splits', to_jsonb(coalesce(p_splits, '{}'))));

  return query execute format(
    $q$
    with cells as (
      select %s as cell, sum(value)::bigint as value from public.stats_daily
       where measure = $1 and day between $2 and $3
       group by () %s
    ), ranked as (
      select c.*, c.value < 10 as small,
             row_number() over (order by c.value, c.cell::text) as n,
             count(*) filter (where c.value < 10) over () as smalls,
             count(*) over () as cells
        from cells c
    )
    select cell,
           case when small or (smalls = 1 and cells > 1 and n = 2) then null else value end,
           small or (smalls = 1 and cells > 1 and n = 2)
      from ranked order by cell::text
    $q$, v_cell, v_cols)
  using p_measure, v_from, v_to;
end
$$;

revoke all on function public.band_from_grade(int), public.build_stats(),
  public.stats_cells(text, date, date, text[]) from public, anon, authenticated;
grant execute on function public.build_stats() to service_role;
grant execute on function public.stats_cells(text, date, date, text[]) to authenticated;
