-- Modules MOD-g4au (docs/specs/modules.md §5.8, Event builder): teams per event. An event's
-- registration block sets how many teams it takes (`registration.max_teams`, 2 to 500 in the
-- block schema, packages/events), and the guest registration functions stop at it. It is now a
-- limit in the register, competitions.teams_per_event (the event builder sits in the
-- competitions module, as the branding pack does, MOD-g4as), set from Modules → Limits for the
-- platform, a kind of organisation or one organiser (competitions.organisation_id; official
-- events, which have none, read the platform's value), between 2 and 500.
--   * The default is 500, today's ceiling, so nothing changes until someone sets a value.
--   * set_event_settings refuses a registration block that asks for more teams than the value in
--     use for the organiser's organisation, in plain words.
--   * Events already set keep their number, so no registered team loses its place; a tightened
--     value reaches the next time an organiser saves the settings.
--   * Nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values ('competitions.teams_per_event', 'competitions', null, 'size', 'count', 'organisation',
    null, 'max', 500, 2, 500, false, array['platform', 'kind', 'organisation'],
    'registration.max_teams (packages/events)');

/** The most teams one event of this organisation may take. */
create function public.event_teams_limit(p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(500, greatest(2,
    public.module_limit_value('competitions.teams_per_event', p_org)))::int
$$;
revoke all on function public.event_teams_limit(uuid) from public, anon;
grant execute on function public.event_teams_limit(uuid) to authenticated;

/**
 * The organiser stores the event's settings from its template (checked by the site against the
 * block schemas) while it is a draft. Taking guest teams needs the legal switch, and makes a
 * registration code for the coaches' link. Teams per event follow the limit (MOD-g4au).
 */
create or replace function public.set_event_settings(p_id uuid, p_settings jsonb, p_year int)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_guest boolean := coalesce((p_settings #>> '{registration,guest_teams}')::boolean, false);
  v_code text;
  v_teams text := p_settings #>> '{registration,max_teams}';
  v_most int;
begin
  select * into c from public.competitions where id = p_id;
  if c.id is null or not public.runs_competition(p_id) then
    raise exception 'only this competition''s organisers can change its settings' using errcode = '42501';
  end if;
  if c.status <> 'draft' then
    raise exception 'settings change only while the competition is a draft' using errcode = '22023';
  end if;
  if jsonb_typeof(p_settings) <> 'object' then
    raise exception 'settings are an object of blocks' using errcode = '22023';
  end if;
  -- Teams per event (MOD-g4au): the value in use for the organiser's organisation.
  if v_teams is not null then
    if v_teams !~ '^[0-9]{1,6}$' then
      raise exception 'the number of teams is a whole number' using errcode = '22023';
    end if;
    v_most := public.event_teams_limit(c.organisation_id);
    if v_teams::int > v_most then
      raise exception 'this event can take at most % teams here: choose % or fewer', v_most,
        v_most using errcode = '22023';
    end if;
  end if;
  if v_guest then
    perform public.guest_switch_check();
    if c.template_id is null then
      raise exception 'guest teams need an event made from a template' using errcode = '22023';
    end if;
    if p_year is null then
      raise exception 'guest teams need the event''s year (for categories)' using errcode = '22023';
    end if;
  end if;
  v_code := case when v_guest then coalesce(c.guest_code, public.new_guest_code()) end;
  update public.competitions
     set event_settings = p_settings, event_year = p_year, guest_code = v_code
   where id = p_id;
  perform public.write_audit('events.settings', 'competition:' || p_id, null,
    jsonb_build_object('guest_teams', v_guest, 'year', p_year), null);
  return v_code;
end
$$;
