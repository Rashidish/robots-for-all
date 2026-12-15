-- Machines badges from Try it challenges (machines spec TI-14, TI-c2b): the certificate service
-- reads which challenges a learner has solved, as it reads their answer-sheet records
-- (badge_records, migration 0019), and awards the badges whose rule counts solved challenges.
--  * Only the challenge ids, never the stars or when: a badge counts solved, not how well.
--  * With the parent's 'record' consent only, like the records themselves.
--  * The nightly check also looks at learners whose stars arrived in the last day.

create function public.badge_challenges(p_learner uuid)
returns table (challenge_id text)
language sql stable security definer
set search_path = ''
as $$
  select s.challenge_id from public.challenge_stars s
   where s.learner_id = p_learner and public.has_consent(p_learner, 'record')
$$;

create or replace function public.learners_with_new_records(p_since interval)
returns table (learner_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select r.learner_id from public.sheet_records r
   where r.received_at > now() - p_since or r.checked_at > now() - p_since
  union
  select s.learner_id from public.challenge_stars s
   where s.received_at > now() - p_since
$$;

revoke all on function public.badge_challenges(uuid) from public, anon, authenticated;
grant execute on function public.badge_challenges(uuid) to service_role;
revoke all on function public.learners_with_new_records(interval) from public, anon, authenticated;
grant execute on function public.learners_with_new_records(interval) to service_role;
