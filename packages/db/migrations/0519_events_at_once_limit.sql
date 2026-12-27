-- Modules MOD-g4ax (docs/specs/modules.md §5.8, Event builder): events at once per organiser.
-- An organiser's school, club, foundation or event organisation could open as many competitions
-- and events as it liked. It is now a limit in the register, competitions.events_at_once (the
-- event builder sits in the competitions module, as teams per event does, MOD-g4au), set from
-- Modules → Limits for the platform, a kind of organisation or one organisation, between 1 and
-- 1 000.
--   * At once means open now: status 'open' and not yet closed (closes_at in the future). Drafts,
--     cancelled and finished events don't count. Official events have no organisation and are
--     not counted or limited.
--   * The default is 1 000, the ceiling, so nothing changes until someone sets a value.
--   * Opening one more past the value is refused in plain words (when one ends, or cancel one);
--     events already open stay open, so a tightened value never closes anything.
--   * Nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values ('competitions.events_at_once', 'competitions', null, 'at_once', 'count', 'organisation',
    null, 'max', 1000, 1, 1000, false, array['platform', 'kind', 'organisation'],
    'set_competition_status (0047)');

/** The most events this organisation may have open at once. */
create function public.events_at_once_limit(p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(1000, greatest(1,
    public.module_limit_value('competitions.events_at_once', p_org)))::int
$$;
revoke all on function public.events_at_once_limit(uuid) from public, anon;
grant execute on function public.events_at_once_limit(uuid) to authenticated;

/** Opening an event (or making one open) counts the organisation's events open now (MOD-g4ax). */
create function public.events_at_once_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_most int;
  v_open int;
begin
  if new.status <> 'open' or new.organisation_id is null or new.official
     or new.closes_at <= now() then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'open' and old.closes_at > now() then
    return new; -- already open and counted: other changes to it go through
  end if;
  v_most := public.events_at_once_limit(new.organisation_id);
  select count(*) into v_open
    from public.competitions c
   where c.organisation_id = new.organisation_id and not c.official and c.status = 'open'
     and c.closes_at > now() and c.id <> new.id;
  if v_open >= v_most then
    raise exception 'your organisation already has % events open at once, the most it may have: open this one when one of them ends, or cancel one', v_open
      using errcode = '22023';
  end if;
  return new;
end
$$;

create trigger events_at_once before insert or update of status, closes_at, organisation_id
  on public.competitions
  for each row execute function public.events_at_once_guard();
