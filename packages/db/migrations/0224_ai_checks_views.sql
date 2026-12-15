-- AI checks of lesson hand-ins, what people see (submissions S4, SUB-4a2): the learner sees
-- "AI checked" with the verdict and tips on their own hand-ins of a lesson; the class's teachers
-- read the checks through the table's own policy (migration 0223). Fixed values only.
--   * Shown only while the `ai_checks` legal switch is on.

/** The AI checks of the caller's own hand-ins of one lesson, newest first. */
create function public.my_hand_in_checks(p_lesson text)
returns table (id text, version int, verdict public.ai_check_verdict,
  code_tip public.ai_check_tip, notes_tip public.ai_check_tip)
language sql stable security definer
set search_path = ''
as $$
  select s.id, c.version, c.verdict, c.code_tip, c.notes_tip
    from public.submissions s
    join public.submission_ai_checks c on c.submission_id = s.id
   where s.context_ref = p_lesson and public.current_learner() = any (s.learner_ids)
     and public.legal_switch_on('ai_checks')
   order by c.version desc
   limit 20
$$;
revoke all on function public.my_hand_in_checks(text) from public, anon;
grant execute on function public.my_hand_in_checks(text) to authenticated;
