-- Try it challenge stars (machines spec TI-14, TI-c2a): a signed-in learner's best stars for each
-- Try it challenge, so they follow the learner to another phone, show on the learner's account
-- and can count towards Machines badges.
--  * Only the best go is kept, never a history of tries: one row per learner and challenge.
--  * Stars never go down: a worse go keeps the stars already earned.
--  * Written only by the learner themselves, with the parent's 'record' consent, through
--    record_challenge_stars(); seen by the learner, their parent or guardian and their teachers
--    (the same rule as answer-sheet records, migration 0010).
--  * Withdrawing consent or deleting the learner removes the rows (on delete cascade).

create table public.challenge_stars (
  learner_id uuid not null references public.learners (id) on delete cascade,
  challenge_id text not null
    check (challenge_id ~ '^[a-z]+(_[a-z]+)*$' and length(challenge_id) <= 30),
  stars smallint not null check (stars between 1 and 3),
  solved_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (learner_id, challenge_id)
);
alter table public.challenge_stars enable row level security;
revoke all on public.challenge_stars from public, anon, authenticated;
grant select on public.challenge_stars to authenticated;
grant select, insert, update, delete on public.challenge_stars to service_role;

create policy who_may on public.challenge_stars for select to authenticated
  using (learner_id = public.current_learner() or public.is_guardian(learner_id)
    or public.staff_sees_learner(learner_id));

/**
 * Keeps a learner's stars for a challenge, solved on their phone (perhaps offline, sent later):
 * the best of what is stored and what is sent. Returns the stars now kept.
 */
create function public.record_challenge_stars(p_challenge text, p_stars int, p_solved_at timestamptz)
returns smallint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_kept smallint;
begin
  if v_learner is null then
    raise exception 'only a signed-in learner records challenge stars' using errcode = '42501';
  end if;
  if not public.has_consent(v_learner, 'record') then
    raise exception 'no consent to keep records for this learner' using errcode = '42501';
  end if;
  if p_stars is null or p_stars not between 1 and 3 then
    raise exception 'stars must be 1, 2 or 3' using errcode = '22023';
  end if;
  insert into public.challenge_stars (learner_id, challenge_id, stars, solved_at)
  values (v_learner, p_challenge, p_stars, least(coalesce(p_solved_at, now()), now()))
  on conflict (learner_id, challenge_id) do update
    set stars = greatest(public.challenge_stars.stars, excluded.stars),
        solved_at = case when excluded.stars > public.challenge_stars.stars
          then excluded.solved_at else public.challenge_stars.solved_at end,
        received_at = now()
  returning stars into v_kept;
  return v_kept;
end;
$$;
revoke all on function public.record_challenge_stars(text, int, timestamptz) from public, anon;
grant execute on function public.record_challenge_stars(text, int, timestamptz) to authenticated;
