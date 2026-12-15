-- Try it rounds on screen (machines spec TI-14, TI-c2d2; competitions CP-4): the Try it rounds a
-- person may enter now, with each round's challenge and target, so the round page can open the
-- machine on that challenge; and the challenge of any round a person may see, so the
-- competitions list and its leaderboards name it. Entering stays with the competition service
-- (migration 0212, ADR-0025).

/** Open Try it rounds this person may enter, with the attempts they have used. */
create function public.tryit_rounds_to_enter()
returns table (
  id uuid, name text, challenge_id text, target numeric, opens_at timestamptz,
  closes_at timestamptz, max_attempts smallint, attempts int
)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.name, c.challenge_id, c.challenge_target, c.opens_at, c.closes_at,
         c.max_attempts, public.competition_attempts(c.id)
    from public.competitions c
   where c.format::text = 'tryit_round' and c.challenge_id is not null
     and c.status = 'open' and c.closes_at > now() and c.opens_at < now() + interval '14 days'
     and public.can_enter_competition(c.id)
   order by c.closes_at
   limit 50
$$;
revoke all on function public.tryit_rounds_to_enter() from public, anon;
grant execute on function public.tryit_rounds_to_enter() to authenticated;

/**
 * The challenge and target of the Try it rounds among these competitions that this person may
 * see (anyone, for a public one): what the list and leaderboards show beside the format.
 */
create function public.tryit_round_challenges(p_ids uuid[])
returns table (id uuid, challenge_id text, target numeric)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.challenge_id, c.challenge_target from public.competitions c
   where c.id = any(p_ids[1:100]) and c.challenge_id is not null
     and public.can_see_competition(c.id)
$$;
revoke all on function public.tryit_round_challenges(uuid[]) from public;
grant execute on function public.tryit_round_challenges(uuid[]) to anon, authenticated;
