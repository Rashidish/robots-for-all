-- Event builder EV-FO, first part (docs/specs/event-builder.md EV-70, EV-71; owner 2026-12-20).
--
-- EV-70: in-person spectators are the venue's or the organiser's decision, not ours. The sample
--   events (make_sample_event) no longer come with a free Spectator ticket; the organiser adds one
--   when the venue allows it. The paid Supporter ticket stays for test payments on the drafts
--   preview.
-- EV-71: follow this event remotely. Module event_follow (on for every kind of organiser by
--   default, switched off in the back office's modules) and its price item 'follow' (a service,
--   free until the owner sets a price; our own events and class events are never priced, EV-48).
--   event_follow(id) tells the Follow page whether following is on for an event and gives the
--   stream link when the organiser added one; events_with_follow() gives the Follow link on the
--   event cards. The live news itself comes from the big screen's own calls (competition_display,
--   competition_leaderboard, competition_bracket, event_now_next), so visibility and the
--   leaderboard setting are kept exactly as on the screen.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_follow', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_follow', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_follow');

insert into public.event_services (id, kind, module) values ('follow', 'service', 'event_follow');

/**
 * Following an event remotely for anyone who can see it: whether the event_follow module is on
 * for it, and the organiser's stream link (only while the event_stream module is on). Null when
 * the event can't be seen.
 */
create function public.event_follow(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  return (select jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'on', public.event_module_on(c.id, 'event_follow'),
      'stream_url', case when public.event_module_on(c.id, 'event_stream') then c.stream_url end)
    from public.competitions c where c.id = p_comp);
end
$$;

/** The open events the caller can see that can be followed (for the Follow link on their cards). */
create function public.events_with_follow() returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(c.id), '{}')
    from public.competitions c
   where c.status = 'open'
     and c.closes_at > now() - interval '7 days'
     and public.can_see_competition(c.id)
     and public.event_module_on(c.id, 'event_follow')
$$;

revoke all on function public.event_follow(uuid), public.events_with_follow()
  from public, anon, authenticated;
grant execute on function public.event_follow(uuid), public.events_with_follow()
  to anon, authenticated;

-- --- EV-70: the sample events without a default spectator ticket ---------------------------------

/**
 * Makes a sample event (super admin): 'timed' is the Rhino Patrol Challenge (timed runs), 'matches'
 * the Rhino Patrol Sumo (round robin then a knockout). Both belong to the sample Rhino Patrol Club,
 * made once with the caller as its admin, and have eight made-up walk-in teams not yet checked in
 * and a paid supporter ticket (R50, test payments on the drafts preview only). No spectator ticket:
 * spectators at the venue are the organiser's choice (EV-70). One of each at a time. Returns the
 * event's id.
 */
create or replace function public.make_sample_event(p_format text default 'timed') returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_comp uuid;
  v_name text;
  v_matches boolean;
begin
  if not public.has_role('super_admin') then
    raise exception 'only a super admin makes the sample event' using errcode = '42501';
  end if;
  if p_format is null or p_format not in ('timed', 'matches') then
    raise exception 'a sample is timed or matches' using errcode = '22023';
  end if;
  v_matches := p_format = 'matches';
  if exists (select 1 from public.competitions c where c.sample
              and (c.format::text = 'robot_match') = v_matches) then
    raise exception 'that sample event is there already; remove it first' using errcode = '22023';
  end if;
  select o.id into v_org from public.organisations o where o.sample limit 1;
  if v_org is null then
    insert into public.organisations (kind, name, province, verified_at, verified_route, sample)
    values ('club', 'Rhino Patrol Club (sample)', 'Gauteng', now(), 'official_email', true)
    returning id into v_org;
  end if;
  insert into public.organisation_staff (organisation_id, user_id, role)
  values (v_org, auth.uid(), 'admin')
  on conflict do nothing;
  insert into public.competitions (organisation_id, name, description, format, brackets,
    opens_at, closes_at, invite_code, status, visibility, template_id, template_version, sample)
  values (v_org,
    case when v_matches then 'Rhino Patrol Sumo' else 'Rhino Patrol Challenge' end,
    case when v_matches
      then 'A sample event for filming: made-up teams in rhino patrol robot matches.'
      else 'A sample event for filming: made-up teams racing rhino patrol robots.' end,
    (case when v_matches then 'robot_match' else 'robot_timed' end)::public.competition_format,
    array['4-6'], now() - interval '1 hour', now() + interval '30 days',
    public.new_invite_code(), 'open', 'public',
    case when v_matches then 'robot-matches' else 'timed-run' end, 1, true)
  returning id into v_comp;
  foreach v_name in array array['Rhino Rangers', 'Thunder Hooves', 'Bush Patrol', 'Dust Devils',
    'Horn Heroes', 'Savanna Sprinters', 'Mud Movers', 'Night Watch'] loop
    insert into public.competition_teams (competition_id, class_id, name, created_by, walk_in)
    values (v_comp, null, v_name, auth.uid(), true);
  end loop;
  -- Straight in: the back office has no drafts marker, and only the drafts preview sells it.
  insert into public.ticket_types (competition_id, name, kind, price_cents, capacity)
  values (v_comp, 'Supporter', 'paid', 5000, 100);
  perform public.write_audit('events.sample_made', 'competition:' || v_comp, null,
    jsonb_build_object('format', p_format), null);
  return v_comp;
end
$$;
