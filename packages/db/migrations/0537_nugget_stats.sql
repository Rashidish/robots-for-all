-- Nuggets NG-d3 (docs/specs/nuggets.md NG-40): Nugget counts in impact reporting. Public class.
-- nugget_learners, per month (as on the last night of the month), per Nugget (Item): learners who
-- played it while signed in that month (Kind 'tried'), and of those, how many got it working
-- ('working') and how many reached every goal ('every_goal'), with the learner splits of
-- stats_learner_facts (language, grade, province, quintile, area, gender, age band, user type).
-- Counts only, read through stats_cells with the minimum group of 10 like every measure. Tries
-- come from nugget_tries (migration 0536), so only learners whose parent gave 'record' consent.
-- Chapters, most improved and weekly Nugget players are NG-d3b: the server doesn't know a
-- Nugget's chapter or this week's Nugget (both are in the site's build), and "most improved"
-- needs a definition from the planning chat.

create function public.build_nugget_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', current_date)::date;
  v_n int;
begin
  delete from public.stats_daily where day = v_month and measure = 'nugget_learners';
  insert into public.stats_daily as s
    (day, measure, item, kind, language, grade, province, quintile, area, gender, age_band,
     user_type, organisation_id, value)
  select v_month, 'nugget_learners', n.nugget_id, k.kind, f.language, f.grade, f.province,
         f.quintile, f.area, f.gender, f.age_band, f.user_type, f.organisation_id, count(*)
    from public.nugget_tries n
    join public.stats_learner_facts f on f.learner_id = n.learner_id
    cross join lateral (
      select 'tried'::text as kind
      union all select 'working' where n.goal_1
      union all select 'every_goal' where n.goal_1 and n.goal_2 and n.goal_3
    ) k
   where n.updated_at >= v_month and n.updated_at < (v_month + interval '1 month')
   group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke all on function public.build_nugget_stats() from public, anon, authenticated;
grant execute on function public.build_nugget_stats() to service_role;

/** The nightly stats (0428), with Nugget counts. */
create or replace function public.build_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.refresh_adult_age_bands();
  return public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats() + public.build_competition_stats()
       + public.build_parent_stats() + public.build_submission_stats()
       + public.build_paper_work_stats() + public.build_room_stats()
       + public.build_newsletter_stats() + public.build_library_stats()
       + public.build_formal_stats() + public.build_board_stats()
       + public.build_inventory_stats() + public.build_learn_your_way_stats()
       + public.build_place_use_stats() + public.build_event_follow_stats()
       + public.build_pilot_stats() + public.build_nugget_stats();
end
$$;
revoke all on function public.build_stats() from public, anon, authenticated;
grant execute on function public.build_stats() to service_role;
