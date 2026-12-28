-- Modules MOD-g4bc (docs/specs/modules.md §5.8, Build together): rooms at once per organisation.
-- An organisation could have as many Build together rooms open at the same time as its groups
-- liked (build together BT-A, migrations 0120 and 0432). It is now a limit in the register,
-- build_together.rooms_at_once, set from Modules → Limits for the platform, a kind of
-- organisation or one organisation, between 1 and 1 000.
--   * Counted from room_log: the organisation's rooms not closed and opened in the last 2 hours
--     (no room stays open longer; a room left open by a service that stopped is not counted).
--   * Only opening a new room is refused. Joining a room already open never is, so nobody is
--     cut off, and lowering the value closes no room.
--   * The default is 1 000, the ceiling, so nothing changes until someone sets a value.
--   * Nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values ('build_together.rooms_at_once', 'build_together', null, 'at_once', 'count',
    'organisation', null, 'max', 1000, 1, 1000, false, array['platform', 'kind', 'organisation'],
    'room_join (0432)');

/** The most Build together rooms one organisation may have open at once. */
create function public.rooms_at_once_limit(p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(1000, greatest(1,
    public.module_limit_value('build_together.rooms_at_once', p_org)))::int
$$;
revoke all on function public.rooms_at_once_limit(uuid) from public, anon;
grant execute on function public.rooms_at_once_limit(uuid) to authenticated;

/** A new room counts the organisation's open rooms (MOD-g4bc); room_join opens rooms only here. */
create function public.rooms_at_once_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_most int;
  v_open int;
begin
  -- Two rooms opened at the same moment must not both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('rooms_at_once:' || new.organisation_id::text));
  v_most := public.rooms_at_once_limit(new.organisation_id);
  select count(*) into v_open
    from public.room_log r
   where r.organisation_id = new.organisation_id
     and r.closed_at is null
     and r.opened_at > now() - interval '2 hours';
  if v_open >= v_most then
    raise exception 'your school or club already has % rooms open, the most it may have at once: join one, or try again when one closes', v_most
      using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function public.rooms_at_once_guard() from public, anon, authenticated;

create trigger rooms_at_once_guard before insert on public.room_log
  for each row execute function public.rooms_at_once_guard();
