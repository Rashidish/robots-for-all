-- Work done on paper and on screen (paper use spec PU-2; requirement PU-4): how much of learners'
-- work is still done on paper, beside the same kind of work done on screen, so reports show what
-- moving it online would change. Counts only, by kind and the learner's usual splits (the report
-- builder's minimum group size applies); rebuilt for the last 3 days each night like the other
-- record measures.
--
--   kind          on paper (work_on_paper)                     on screen (work_on_screen)
--   answer_sheet  an answer sheet's code typed in from paper    (none yet: the sheet is paper)
--   formal_task   a formal mark with no hand-in (paper work)    a formal mark on a hand-in
--   hand_in       a teacher's Collect hand-in (paper work       a learner's own hand-in
--                 photographed)
--
-- Junior observations aren't split: the app doesn't record whether a teacher noted them on paper
-- first (spec §4, PU-4 note).

create function public.build_paper_work_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_n int;
begin
  delete from public.stats_daily
   where day >= v_from and measure in ('work_on_paper', 'work_on_screen');
  insert into public.stats_daily as s
    (day, measure, item, kind, language, grade, province, quintile, area, gender, age_band,
     user_type, organisation_id, value)
  select w.day, w.measure, w.item, w.kind, f.language, f.grade, f.province, f.quintile, f.area,
         f.gender, f.age_band, f.user_type, f.organisation_id, count(*)
    from (
      select r.received_at::date as day, 'work_on_paper' as measure, r.lesson_id as item,
             'answer_sheet' as kind, r.learner_id
        from public.sheet_records r
       where r.revoked_at is null and r.received_at::date >= v_from
      union all
      select m.marked_at::date,
             case when m.submission_id is null then 'work_on_paper' else 'work_on_screen' end,
             null, 'formal_task', m.learner_id
        from public.task_marks m
       where m.status = 'marked' and m.marked_at::date >= v_from
      union all
      select x.handed_in_at::date,
             case when x.submitted_by_adult is not null then 'work_on_paper'
                  else 'work_on_screen' end,
             case when x.allocation_id is null then x.context_ref end, 'hand_in', l.id
        from public.submissions x
        cross join lateral unnest(x.learner_ids) l(id)
       where x.handed_in_at::date >= v_from and not exists (
         select 1 from public.submission_items i where i.submission_id = x.id and i.is_test)
    ) w
    join public.stats_learner_facts f on f.learner_id = w.learner_id
   group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function public.build_stats() returns int
language sql security definer
set search_path = ''
as $$
  select public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats() + public.build_competition_stats()
       + public.build_parent_stats() + public.build_submission_stats()
       + public.build_paper_work_stats()
$$;

revoke all on function public.build_paper_work_stats(), public.build_stats()
  from public, anon, authenticated;
grant execute on function public.build_paper_work_stats(), public.build_stats() to service_role;
