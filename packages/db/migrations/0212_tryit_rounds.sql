-- A Try it challenge as a competition round (machines spec TI-14, TI-c2d1; competitions CP-4):
-- a new simulator format, "Try it round". The organiser picks one Try it challenge and one of its
-- targets: everyone works to the same target. An entry is the machine's slider values: the
-- competition service (apps/compete) works out the machine's steady measures from them, checks
-- the target and writes the entry as the service role, as it does for simulator runs (ADR-0025).
-- Entries go in competition_entries like any other, so leaderboards, results, certificates and
-- statistics need no change: the "course" is the challenge's id with hyphens.

alter type public.competition_format add value if not exists 'tryit_round';

alter table public.competitions
  add column challenge_id text
    check (challenge_id ~ '^[a-z]+(_[a-z]+)*$' and length(challenge_id) <= 30),
  add column challenge_target numeric check (challenge_target between -100000 and 100000);
-- The enum's new value can't be used in this transaction, so the checks compare its text.
alter table public.competitions add constraint competitions_challenge check (
  (challenge_id is null) = (challenge_target is null)
  and (challenge_id is null or format::text = 'tryit_round')
);

/** A Try it round can't open until its challenge and target are chosen. */
create function public.tryit_round_ready() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.format::text = 'tryit_round' and new.status = 'open' and new.challenge_id is null then
    raise exception 'choose the Try it challenge and its target first' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger tryit_round_ready before insert or update on public.competitions
  for each row execute function public.tryit_round_ready();

/**
 * The organiser (or, for an official competition, a competition manager) chooses a Try it
 * round's challenge and its one target while it is a draft. The page checks the challenge and
 * target against the site's Try its; the competition service checks every entry against them.
 */
create function public.set_competition_challenge(p_id uuid, p_challenge text, p_target numeric)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare c public.competitions;
begin
  select * into c from public.competitions where id = p_id;
  if c.id is null
     or not (public.organises_competition(p_id)
             or (c.official and public.has_role('competition_manager'))) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  if c.format::text <> 'tryit_round' then
    raise exception 'only a Try it round has a challenge' using errcode = '22023';
  end if;
  if c.status <> 'draft' then
    raise exception 'only a draft can be changed' using errcode = '22023';
  end if;
  if p_challenge is null or p_target is null then
    raise exception 'choose a challenge and a target' using errcode = '22023';
  end if;
  update public.competitions set challenge_id = p_challenge, challenge_target = p_target
   where id = p_id;
end
$$;
revoke all on function public.set_competition_challenge(uuid, text, numeric) from public, anon;
grant execute on function public.set_competition_challenge(uuid, text, numeric) to authenticated;

/**
 * A Try it round's challenge and target, for anyone who may enter it: the competition service
 * asks with the entrant's session, and Try it shows the round's goal.
 */
create function public.competition_challenge(p_id uuid)
returns table (challenge_id text, target numeric)
language sql stable security definer
set search_path = ''
as $$
  select c.challenge_id, c.challenge_target from public.competitions c
   where c.id = p_id and c.challenge_id is not null
     and (public.can_enter_competition(p_id) or public.organises_competition(p_id))
$$;
revoke all on function public.competition_challenge(uuid) from public, anon;
grant execute on function public.competition_challenge(uuid) to authenticated;

-- A Try it round is entered like a simulator challenge, under the same switch.
create or replace function public.can_enter_competition(p_id uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_home boolean;
  v_group boolean;
begin
  select * into c from public.competitions where id = p_id;
  if not found or c.status <> 'open' or c.hidden_at is not null or c.needs_check
     or c.format::text not in ('sim_challenge', 'season_run', 'maze_day', 'tryit_round') then
    return false;
  end if;
  if v_learner is null and v_adult is null then return false; end if;
  -- Adults enter only in an adults or teachers bracket.
  if v_learner is null and not (c.brackets && array['adults', 'teachers']) then return false; end if;
  v_home := case when c.class_id is not null then public.in_class(c.class_id)
                 else public.in_organisation(c.organisation_id) end;
  v_group := exists (
    select 1 from public.competition_groups g
     where g.competition_id = p_id
       and (case when g.class_id is not null then public.in_class(g.class_id)
                 else public.in_organisation(g.organisation_id) end));
  return case c.entry
    when 'open' then public.can_see_competition(p_id)
    when 'invited' then v_home or v_group
    else v_home
  end;
end
$$;

create or replace function public.competition_needs(p_official boolean, p_format public.competition_format,
  p_template text, p_org uuid, p_class uuid) returns text[]
language sql stable security definer
set search_path = ''
as $$
  select array_remove(array[
    'competitions',
    case when p_official then 'official_competitions' else 'community_competitions' end,
    case when p_format::text in ('sim_challenge', 'season_run', 'maze_day', 'tryit_round')
           then 'simulator_challenges'
         when p_format::text in ('robot_timed', 'robot_showcase') then 'real_robot_events'
         when p_format::text = 'robot_match' then 'match_play' end,
    -- Hosted events: a template other than the format's built-in one (every competition links
    -- its format's built-in template, migration 0101).
    case when p_template is not null and p_template is distinct from public.format_template(p_format)
         then 'hosted_events' end,
    case when not p_official and p_org is not null then
      (select 'organiser_' || o.kind::text from public.organisations o where o.id = p_org) end,
    case when not p_official and p_class is not null then 'organiser_classes' end
  ], null)
$$;
