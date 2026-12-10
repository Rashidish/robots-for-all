-- Community project library PL-d3 (docs/specs/project-library.md PL-11): the library's statistics
-- by phase, and projects shared and built, into impact reporting (counts only, minimum group size
-- 10 by stats_cells). Replaces build_library_stats (0157):
--   library_published  now also by phase (item: junior, build, control, integrate)
--   library_shared     projects shared, original or remix, by phase, with the maker's facts
--                      (grade, province, quintile and area for school type, gender, age band)
--   library_built      "I built it" reactions, by the project's phase (who built it is a hash)

create or replace function public.build_library_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_rows int := 0;
  v_n int;
begin
  delete from public.stats_daily
   where day >= v_from
     and measure in ('library_published', 'library_reactions', 'library_levels_reached',
                     'library_shared', 'library_built');
  delete from public.stats_daily
   where day = current_date
     and measure in ('library_makers_level', 'library_makers_title', 'library_makers_projects');

  -- Today's snapshot of every maker with a published project (withdrawn ones still count, as on
  -- the maker card; removed ones don't).
  with makers as (
    select p.owner_learner, p.owner_adult, count(*)::int as published
      from public.library_projects p
     where p.published_at is not null and p.status <> 'removed'
     group by 1, 2
  ), cards as (
    select m.*, public.library_maker_card(m.owner_learner, m.owner_adult) as card from makers m
  ), rows as (
    select c.owner_learner, c.owner_adult, x.measure, x.kind
      from cards c
     cross join lateral (
       select 'library_makers_level' as measure,
              ('{starter,tinkerer,builder,maker,engineer,inventor}'::text[])
                [(c.card ->> 'level')::int + 1] as kind
       union all
       select 'library_makers_title',
              ('{spark,trailblazer,pioneer,visionary,legend}'::text[])
                [(c.card ->> 'title')::int + 1]
       union all
       select 'library_makers_projects',
              case when c.published = 1 then 'one' when c.published <= 3 then 'two_to_three'
                   when c.published <= 6 then 'four_to_six' else 'seven_plus' end
     ) x
  )
  insert into public.stats_daily as s
    (day, measure, kind, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select current_date, r.measure, r.kind, f.language, f.grade,
         coalesce(f.province, a.province), f.quintile, f.area,
         coalesce(f.gender, a.gender::text), coalesce(f.age_band, a.age_band),
         coalesce(f.user_type, 'adult'), f.organisation_id, count(*)
    from rows r
    left join public.stats_learner_facts f on f.learner_id = r.owner_learner
    left join public.adults a on a.user_id = r.owner_adult
   group by 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Projects published, original or remix, by phase (by the day first published).
  insert into public.stats_daily as s
    (day, measure, kind, item, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select p.published_at::date, 'library_published',
         case when p.remix_of is null then 'original' else 'remix' end,
         ('{junior,build,control,integrate}'::text[])[p.phase + 1],
         f.language, f.grade, coalesce(f.province, a.province), f.quintile, f.area,
         coalesce(f.gender, a.gender::text), coalesce(f.age_band, a.age_band),
         coalesce(f.user_type, 'adult'), f.organisation_id, count(*)
    from public.library_projects p
    left join public.stats_learner_facts f on f.learner_id = p.owner_learner
    left join public.adults a on a.user_id = p.owner_adult
   where p.published_at >= v_from and p.status <> 'removed'
   group by 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Projects shared, original or remix, by phase (by the day of the newest share: a new version
  -- moves its day; projects removed by a moderator still count as shared).
  insert into public.stats_daily as s
    (day, measure, kind, item, language, grade, province, quintile, area, gender, age_band,
     user_type, organisation_id, value)
  select p.shared_at::date, 'library_shared',
         case when p.remix_of is null then 'original' else 'remix' end,
         ('{junior,build,control,integrate}'::text[])[p.phase + 1],
         f.language, f.grade, coalesce(f.province, a.province), f.quintile, f.area,
         coalesce(f.gender, a.gender::text), coalesce(f.age_band, a.age_band),
         coalesce(f.user_type, 'adult'), f.organisation_id, count(*)
    from public.library_projects p
    left join public.stats_learner_facts f on f.learner_id = p.owner_learner
    left join public.adults a on a.user_id = p.owner_adult
   where p.shared_at >= v_from
   group by 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Projects built by readers (the 🛠️ "I built it" reaction), by the project's phase. Who built
  -- it is a hash, so there are no splits by person.
  insert into public.stats_daily as s (day, measure, kind, item, value)
  select r.reacted_at::date, 'library_built', 'built',
         ('{junior,build,control,integrate}'::text[])[p.phase + 1], count(*)
    from public.library_reactions r
    join public.library_projects p on p.id = r.project
   where r.kind = 'built' and r.reacted_at >= v_from
   group by 1, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Reactions given, by kind (who gave them is a hash: nothing about the person).
  insert into public.stats_daily as s (day, measure, kind, value)
  select r.reacted_at::date, 'library_reactions', r.kind, count(*)
    from public.library_reactions r
   where r.reacted_at >= v_from
   group by 1, 3
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Levels reached, by level and how long after the maker's first published project.
  insert into public.stats_daily as s
    (day, measure, kind, item, language, grade, province, quintile, area, gender, age_band,
     user_type, organisation_id, value)
  select w.reached_at::date, 'library_levels_reached', substr(w.badge, 7),
         case when w.reached_at < w.first + interval '1 month' then '0-1m'
              when w.reached_at < w.first + interval '3 months' then '1-3m'
              when w.reached_at < w.first + interval '6 months' then '3-6m'
              when w.reached_at < w.first + interval '12 months' then '6-12m'
              else '12m+' end,
         f.language, f.grade, coalesce(f.province, a.province), f.quintile, f.area,
         coalesce(f.gender, a.gender::text), coalesce(f.age_band, a.age_band),
         coalesce(f.user_type, 'adult'), f.organisation_id, count(*)
    from (
      select x.*, (select min(p.published_at) from public.library_projects p
                    where p.published_at is not null
                      and (p.owner_learner = x.learner_id or p.owner_adult = x.user_id)) as first
        from public.library_maker_awards x
       where x.badge like 'level-%' and x.reached_at >= v_from
    ) w
    left join public.stats_learner_facts f on f.learner_id = w.learner_id
    left join public.adults a on a.user_id = w.user_id
   group by 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end
$$;
