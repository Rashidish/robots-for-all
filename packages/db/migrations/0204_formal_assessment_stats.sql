-- Formal assessment counts into impact reporting (assessment ASM-7c, FR-R5): counts only, per
-- learner and the learner's usual splits (grade, province, quintile, area, gender, age band), so
-- the report builder's minimum group size of 10 applies to every cell, the gender split included.
-- Never an individual mark: a code is counted, not who got it. Rebuilt for the last 3 days each
-- night like the other record measures.
--
--   measure                  kind                          day
--   formal_tasks_given       (none)                        the task's due date
--   formal_tasks_marked      marked | excused | missing    when it was marked
--   formal_tasks_moderated   school | cluster | district   when the moderation was signed
--                            | province
--   formal_hand_ins          on_time | late                when it was handed in
--   formal_codes             code_one … code_seven         when the term was signed off

create function public.build_formal_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_n int;
begin
  delete from public.stats_daily
   where day >= v_from and measure in ('formal_tasks_given', 'formal_tasks_marked',
     'formal_tasks_moderated', 'formal_hand_ins', 'formal_codes');
  insert into public.stats_daily as s
    (day, measure, item, kind, language, grade, province, quintile, area, gender, age_band,
     user_type, organisation_id, value)
  select w.day, w.measure, null, w.kind, f.language, f.grade, f.province, f.quintile, f.area,
         f.gender, f.age_band, f.user_type, f.organisation_id, count(*)
    from (
      select (a.due_at at time zone 'Africa/Johannesburg')::date as day,
             'formal_tasks_given' as measure, null::text as kind, cl.learner_id
        from public.task_allocations a
        join public.class_learners cl
          on cl.class_id = a.class_id and public.allocation_has(a, cl.learner_id)
       where (a.due_at at time zone 'Africa/Johannesburg')::date >= v_from
      union all
      select m.marked_at::date, 'formal_tasks_marked', m.status::text, m.learner_id
        from public.task_marks m
       where m.marked_at::date >= v_from
      union all
      select d.signed_at::date, 'formal_tasks_moderated', d.layer, x.id
        from public.moderations d
        cross join lateral unnest(d.sample) x(id)
       where d.signed_at is not null and d.signed_at::date >= v_from
      union all
      select h.handed_in_at::date, 'formal_hand_ins',
             case when h.late then 'late' else 'on_time' end, l.id
        from public.submissions h
        cross join lateral unnest(h.learner_ids) l(id)
       where h.allocation_id is not null and h.handed_in_at::date >= v_from
      union all
      select t.signed_at::date, 'formal_codes', 'code_' || (array['one', 'two', 'three', 'four', 'five', 'six', 'seven'])[e.code], e.learner_id
        from public.term_signoffs t
        join public.subject_entries e
          on e.class_id = t.class_id and e.year = t.year and e.term = t.term
       where t.signed_at::date >= v_from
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
       + public.build_paper_work_stats() + public.build_room_stats()
       + public.build_newsletter_stats() + public.build_library_stats()
       + public.build_formal_stats()
$$;

revoke all on function public.build_formal_stats(), public.build_stats()
  from public, anon, authenticated;
grant execute on function public.build_formal_stats(), public.build_stats() to service_role;
