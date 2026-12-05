-- Submissions S1, part d (docs/specs/submissions.md FR-S14, FR-S15): teachers give feedback on
-- what their class handed in (buttons plus an optional short comment), learners see it, and
-- hand-ins are counted into impact reporting (counts only, minimum group size by stats_cells).

/**
 * A teacher or coach who sees one of the learners on a submission gives feedback (FR-S14). "Try
 * again" can ask for changes: the learner may hand in again (§5). Audited, without the comment.
 */
create function public.give_feedback(p_submission text, p_kind public.submission_feedback_kind,
  p_comment text, p_changes boolean) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_adult uuid := public.current_adult();
begin
  if v_adult is null then raise exception 'Sign in as a teacher or coach'; end if;
  if not exists (select 1 from public.submissions s, unnest(s.learner_ids) l(id)
      where s.id = p_submission and public.staff_sees_learner(l.id)) then
    raise exception 'Not a learner in your class';
  end if;
  if p_comment is not null and length(trim(p_comment)) = 0 then p_comment := null; end if;
  if length(p_comment) > 280 then raise exception 'Keep the comment short (280 letters)'; end if;
  insert into public.submission_feedback (submission_id, given_by, kind, comment,
      changes_requested)
    values (p_submission, v_adult, p_kind, trim(p_comment), coalesce(p_changes, false))
    returning id into v_id;
  update public.submissions
     set status = case when coalesce(p_changes, false) then 'changes_requested'::public.submission_status
                       else 'feedback'::public.submission_status end
   where id = p_submission and locked_at is null;
  perform public.write_audit('submissions.feedback', 'submission:' || p_submission, null,
    jsonb_build_object('kind', p_kind, 'changes', coalesce(p_changes, false)), null);
  return v_id;
end;
$$;
revoke all on function public.give_feedback(text, public.submission_feedback_kind, text, boolean)
  from public, anon;
grant execute on function public.give_feedback(text, public.submission_feedback_kind, text, boolean)
  to authenticated;

/** A learner's own hand-ins for a lesson, newest first, with the latest feedback (§4.1 step 5). */
create function public.my_hand_ins(p_lesson text) returns table (id text, version int,
  handed_in_at timestamptz, late boolean, status public.submission_status,
  feedback public.submission_feedback_kind, comment text)
language sql stable security definer
set search_path = ''
as $$
  select s.id, s.version, s.handed_in_at, s.late, s.status, f.kind, f.comment
    from public.submissions s
    left join lateral (select x.kind, x.comment from public.submission_feedback x
      where x.submission_id = s.id order by x.given_at desc limit 1) f on true
   where s.context_ref = p_lesson and public.current_learner() = any (s.learner_ids)
   order by s.version desc
   limit 20
$$;
revoke all on function public.my_hand_ins(text) from public, anon;
grant execute on function public.my_hand_ins(text) to authenticated;

-- --- Counts into impact reporting (FR-S15) ---------------------------------------------------

/**
 * Hand-ins per day, lesson (item, so the phase filter works) and on time or late (kind), with
 * the learner's facts. Rebuilt for the last 3 days each night, like the other daily measures.
 */
create function public.build_submission_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_n int;
begin
  delete from public.stats_daily where day >= v_from and measure = 'submissions';
  insert into public.stats_daily as s
    (day, measure, item, kind, language, grade, province, quintile, area, gender, age_band,
     user_type, organisation_id, value)
  select x.handed_in_at::date, 'submissions', x.context_ref,
         case when x.late then 'late' else 'on_time' end, f.language, f.grade, f.province,
         f.quintile, f.area, f.gender, f.age_band, f.user_type, f.organisation_id, count(*)
    from public.submissions x
    cross join lateral unnest(x.learner_ids) l(id)
    join public.stats_learner_facts f on f.learner_id = l.id
   where x.handed_in_at >= v_from and not exists (
     select 1 from public.submission_items i where i.submission_id = x.id and i.is_test)
   group by 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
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
$$;

revoke all on function public.build_submission_stats(), public.build_stats()
  from public, anon, authenticated;
grant execute on function public.build_submission_stats(), public.build_stats() to service_role;
