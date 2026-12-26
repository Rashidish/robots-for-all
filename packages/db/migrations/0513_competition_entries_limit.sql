-- Modules MOD-g4at (docs/specs/modules.md §5.8, Competitions): entries per learner per
-- competition. An organiser chooses how many entries each entrant may make, 1 to 20, fixed in
-- set_competition_attempts (migration 0048), and a new competition starts at 5. It is now a limit
-- in the register, competitions.entries_per_entrant, set from Modules → Limits for the platform,
-- a kind of organisation or one organiser (competitions.organisation_id; official competitions,
-- which have none, read the platform's value), between 1 and 20.
--   * The default is 20, today's ceiling, so nothing changes until someone sets a value.
--   * §5.8 calls it a quota; it is counted per competition, not per day or week, so it is declared
--     as a size (the register asks every quota for a time window).
--   * The organiser can't choose more than the value in use for their organisation:
--     set_competition_attempts refuses in plain words, and a new competition starts at 5 or the
--     value, whichever is fewer.
--   * Competitions already set keep their number, so nobody's entries change under them while a
--     competition is open; a tightened value reaches every competition set up after it.
--   * Nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values ('competitions.entries_per_entrant', 'competitions', null, 'size', 'count', 'person',
    null, 'max', 20, 1, 20, false, array['platform', 'kind', 'organisation'],
    'set_competition_attempts (0048)');

/** The most entries an organiser may give each entrant in this organisation's competitions. */
create function public.competition_entries_limit(p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(20, greatest(1,
    public.module_limit_value('competitions.entries_per_entrant', p_org)))::int
$$;
revoke all on function public.competition_entries_limit(uuid) from public, anon;
grant execute on function public.competition_entries_limit(uuid) to authenticated;

/** A new competition starts at 5 entries, or fewer when the limit is lower (MOD-g4at). */
create function public.competition_entries_start() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  new.max_attempts := least(new.max_attempts, public.competition_entries_limit(new.organisation_id));
  return new;
end
$$;
revoke all on function public.competition_entries_start() from public, anon, authenticated;
create trigger competition_entries_start before insert on public.competitions
  for each row execute function public.competition_entries_start();

/** An organiser sets how many entries each entrant may make, while the competition is a draft. */
create or replace function public.set_competition_attempts(p_id uuid, p_max int) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_most int;
begin
  if not public.organises_competition(p_id) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  if p_max is null or p_max not between 1 and 20 then
    raise exception 'between 1 and 20 attempts' using errcode = '22023';
  end if;
  -- Entries per entrant (MOD-g4at): the value in use for the organiser's organisation.
  select public.competition_entries_limit(c.organisation_id) into v_most
    from public.competitions c where c.id = p_id;
  if p_max > v_most then
    raise exception 'each entrant may have at most % entries here: choose % or fewer', v_most,
      v_most using errcode = '22023';
  end if;
  update public.competitions set max_attempts = p_max where id = p_id and status = 'draft';
  if not found then
    raise exception 'only a draft can be changed' using errcode = '22023';
  end if;
end
$$;
