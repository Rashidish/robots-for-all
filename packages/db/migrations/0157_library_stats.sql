-- Community project library PL-e3c (docs/specs/project-library.md §4a "Data", PL-17): the
-- library's statistics into impact reporting. Counts only, built into stats_daily like every other
-- measure and hidden below the minimum group size by stats_cells. Learners carry their facts
-- (grade, province, quintile, gender, age band, school or club); adults their own province, gender
-- and age band. Reactions are kept as hashes of the account (0148), so they are counted by kind
-- only.
--   library_makers_level     makers with a published project on the day (a snapshot), by level
--   library_makers_title     the same, by title
--   library_makers_projects  the same, by how many projects they have published (1, 2–3, 4–6, 7+)
--   library_published        projects published, original or remix
--   library_reactions        reactions given, by kind
--   library_levels_reached   levels reached (from 0155), by level and how long after the maker's
--                            first published project (Lesson: 0-1m, 1-3m, 3-6m, 6-12m, 12m+)

create function public.build_library_stats() returns int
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
     and measure in ('library_published', 'library_reactions', 'library_levels_reached');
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

  -- Projects published, original or remix (by the day first published).
  insert into public.stats_daily as s
    (day, measure, kind, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select p.published_at::date, 'library_published',
         case when p.remix_of is null then 'original' else 'remix' end,
         f.language, f.grade, coalesce(f.province, a.province), f.quintile, f.area,
         coalesce(f.gender, a.gender::text), coalesce(f.age_band, a.age_band),
         coalesce(f.user_type, 'adult'), f.organisation_id, count(*)
    from public.library_projects p
    left join public.stats_learner_facts f on f.learner_id = p.owner_learner
    left join public.adults a on a.user_id = p.owner_adult
   where p.published_at >= v_from and p.status <> 'removed'
   group by 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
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

create or replace function public.build_stats() returns int
language sql security definer
set search_path = ''
as $$
  select public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats() + public.build_competition_stats()
       + public.build_parent_stats() + public.build_submission_stats()
       + public.build_paper_work_stats() + public.build_room_stats()
       + public.build_newsletter_stats() + public.build_library_stats()
$$;

revoke all on function public.build_library_stats() from public, anon, authenticated;
grant execute on function public.build_library_stats() to service_role;
