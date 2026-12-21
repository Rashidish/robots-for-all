-- Learn your way LW-c5 (docs/specs/learn-your-way.md LW-20): counts for impact reporting, so we
-- can show learning outside schools. Counts only, into stats_daily once per month (like the
-- inventory counts); the report builder's minimum group size (10) hides any smaller cell. No
-- person is named and nothing new is collected: the way, the quiz level and a group's path are
-- settings already kept (migrations 0310, 0311, 0313).
--   * lw_view: people by their way into lessons (Kind: school or you). Learners are counted with
--     their chosen way, else their default (a learner in a school class For School, any other
--     For You, LW-3), with the usual learner splits; User type is the kind of organisation
--     (school, club, foundation, family, personal). Adults are counted only when they chose a
--     way (User type adult).
--   * lw_start_level: people with a level from *Where should I start?* or test out (Kind: the
--     level), learners with their splits, adults as adult.
--   * lw_path_learners: learners in groups following a path (Item: the path), by the kind of
--     organisation (clubs, families, foundation centres; never a school class, 0313).
--   * lw_lessons: answer sheet records made in the month (not revoked), per lesson (Item), by the
--     learner's way (Kind) and kind of organisation (User type). A lesson's level comes from the
--     lesson (worked out at build), so lessons by level read from the lesson split.
-- Earlier months keep the value they had at the month's end; the current month is rebuilt
-- nightly.

create function public.lw_learner_way(p_learner uuid, p_user_type text) returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select s.way from public.lesson_way_settings s where s.learner_id = p_learner),
    case when p_user_type = 'school' then 'school' else 'you' end)
$$;

create function public.build_learn_your_way_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', current_date)::date;
  v_total int := 0;
  v_n int;
begin
  delete from public.stats_daily
   where day = v_month
     and measure in ('lw_view', 'lw_start_level', 'lw_path_learners', 'lw_lessons');

  insert into public.stats_daily as s
    (day, measure, kind, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select v_month, 'lw_view', public.lw_learner_way(f.learner_id, f.user_type), f.language,
         f.grade, f.province, f.quintile, f.area, f.gender, f.age_band, f.user_type,
         f.organisation_id, count(*)
    from public.stats_learner_facts f
   group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  insert into public.stats_daily as s (day, measure, kind, user_type, value)
  select v_month, 'lw_view', w.way, 'adult', count(*)
    from public.lesson_way_settings w
   where w.user_id is not null and w.way is not null
   group by 1, 2, 3, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  insert into public.stats_daily as s
    (day, measure, kind, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select v_month, 'lw_start_level', w.start_level, f.language, f.grade, f.province, f.quintile,
         f.area, f.gender, f.age_band, f.user_type, f.organisation_id, count(*)
    from public.lesson_way_settings w
    join public.stats_learner_facts f on f.learner_id = w.learner_id
   where w.start_level is not null
   group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  insert into public.stats_daily as s (day, measure, kind, user_type, value)
  select v_month, 'lw_start_level', w.start_level, 'adult', count(*)
    from public.lesson_way_settings w
   where w.user_id is not null and w.start_level is not null
   group by 1, 2, 3, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  insert into public.stats_daily as s
    (day, measure, item, province, quintile, area, user_type, organisation_id, value)
  select v_month, 'lw_path_learners', p.path_id, p.province, p.quintile, p.area, p.kind,
         p.organisation_id, count(*)
    from (
      select distinct c.path_id, cl.learner_id, o.province, o.quintile, o.area::text as area,
             o.kind::text as kind,
             case when o.kind::text in ('school', 'club', 'foundation') then o.id end
               as organisation_id
        from public.classes c
        join public.class_learners cl on cl.class_id = c.id
        join public.organisations o on o.id = c.organisation_id
       where c.path_id is not null
    ) p
   group by 1, 2, 3, 4, 5, 6, 7, 8
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  insert into public.stats_daily as s
    (day, measure, item, kind, language, grade, province, quintile, area, gender, age_band,
     user_type, organisation_id, value)
  select v_month, 'lw_lessons', r.lesson_id, public.lw_learner_way(f.learner_id, f.user_type),
         f.language, f.grade, f.province, f.quintile, f.area, f.gender, f.age_band, f.user_type,
         f.organisation_id, count(*)
    from public.sheet_records r
    join public.stats_learner_facts f on f.learner_id = r.learner_id
   where r.revoked_at is null
     and r.recorded_at >= v_month and r.recorded_at < (v_month + interval '1 month')
   group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  return v_total + v_n;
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
       + public.build_formal_stats() + public.build_board_stats()
       + public.build_inventory_stats() + public.build_learn_your_way_stats()
$$;

revoke all on function public.lw_learner_way(uuid, text), public.build_learn_your_way_stats(),
  public.build_stats() from public, anon, authenticated;
grant execute on function public.build_learn_your_way_stats(), public.build_stats()
  to service_role;
