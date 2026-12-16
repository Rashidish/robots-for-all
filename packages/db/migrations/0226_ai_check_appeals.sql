-- AI checks of lesson hand-ins, appeals (submissions S4, SUB-4c; spec §6.1 rule 4): any AI check
-- can be sent to a person. The learner (or their parent) asks the teacher to look; the class's
-- teachers see the request beside the hand-in, and the teacher's own feedback answers it. The AI's
-- verdict is then shown as answered by the teacher. Behind the `ai_checks` legal switch.

alter table public.submission_ai_checks
  add column appealed_at timestamptz,
  add column answered_at timestamptz;

/** The learner or their parent asks a person to look at an AI check. */
create function public.appeal_ai_check(p_submission text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v public.submissions;
begin
  if not public.legal_switch_on('ai_checks') then return false; end if;
  select * into v from public.submissions where id = p_submission;
  if v.id is null or not (
       public.current_learner() = any (v.learner_ids)
       or exists (select 1 from unnest(v.learner_ids) l where public.is_guardian(l))) then
    raise exception 'Not your work' using errcode = '42501';
  end if;
  update public.submission_ai_checks
     set appealed_at = coalesce(appealed_at, now())
   where submission_id = v.id and version = v.version and answered_at is null;
  return found;
end
$$;
revoke all on function public.appeal_ai_check(text) from public, anon;
grant execute on function public.appeal_ai_check(text) to authenticated;

/** A teacher's feedback answers any open appeal on that hand-in's AI check. */
create function public.ai_check_answer_appeal() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.submission_ai_checks c
     set answered_at = now()
    from public.submissions s
   where s.id = new.submission_id and c.submission_id = s.id and c.version = s.version
     and c.appealed_at is not null and c.answered_at is null;
  return new;
end
$$;
create trigger submission_feedback_answers_ai_appeal
  after insert on public.submission_feedback
  for each row execute function public.ai_check_answer_appeal();

drop function public.my_hand_in_checks(text);
/** The AI checks of the caller's own hand-ins of one lesson, newest first. */
create function public.my_hand_in_checks(p_lesson text)
returns table (id text, version int, verdict public.ai_check_verdict,
  code_tip public.ai_check_tip, notes_tip public.ai_check_tip, photo_tip public.ai_check_tip,
  appealed boolean, answered boolean)
language sql stable security definer
set search_path = ''
as $$
  select s.id, c.version, c.verdict, c.code_tip, c.notes_tip, c.photo_tip,
         c.appealed_at is not null, c.answered_at is not null
    from public.submissions s
    join public.submission_ai_checks c on c.submission_id = s.id
   where s.context_ref = p_lesson and public.current_learner() = any (s.learner_ids)
     and public.legal_switch_on('ai_checks')
   order by c.version desc
   limit 20
$$;
revoke all on function public.my_hand_in_checks(text) from public, anon;
grant execute on function public.my_hand_in_checks(text) to authenticated;
