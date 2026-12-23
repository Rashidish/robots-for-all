-- Event builder EV-ME, first part (EV-ME-a; docs/specs/event-builder.md EV-80, EV-83 to EV-85;
-- owner 2026-12-22).
--
-- EV-80: My event for a learner in a registered team. my_events() gives the learner's events that
--   are on (a run of the event's schedule within the last 12 hours or the next 36), each with the
--   team's next slot; my_event(id) gives one event in full: the team's next slot (table, hall,
--   planned time and how many teams are before it in the live queue), the whole programme of
--   runs for every table, and the organiser's other events on now that the learner may watch.
--   Module event_my_event (on for every kind of organiser, switched off in the back office).
-- EV-83: counted in teams, not minutes. The live queue is the event's runs not yet scored, in
--   their order on each table; the teams before you are the unscored runs on your table ahead of
--   your next one (a run under way counts until it is scored). The organiser sets how many teams
--   before you count as on deck (competitions.on_deck_teams, default 3, 1 to 10); the event is
--   one hall (competitions.venue), so the count is per hall. Times are only the planned times.
-- EV-85: no location. Nothing here asks for or keeps where anyone is; the hall and table come from
--   the programme only.
-- Nicknames only: the learner's own team by its name, other teams by name only where the learner
--   may see the leaderboard, and never while a name waits for a moderator. Never a member list.
-- Threat notes:
--   * Only the signed-in learner (current_learner) gets anything, and only for a team they are a
--     member of; adults get null (their notices come with EV-ME-c).
--   * The watch list holds only events of the same organiser that the learner may already see the
--     leaderboard of, with following on and free (no Follow ticket asked, EV-FO-b3c): it shows
--     nothing the Follow page doesn't.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_my_event', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_my_event', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_my_event');

alter table public.competitions
  add column on_deck_teams smallint not null default 3 check (on_deck_teams between 1 and 10);

/** How many teams before yours count as on deck at this event (the organiser only). */
create function public.event_on_deck_teams(p_comp uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select case when public.confirms_results(p_comp) then
    (select c.on_deck_teams::int from public.competitions c where c.id = p_comp) end
$$;

/** Sets how many teams before yours count as on deck (the organiser, 1 to 10). */
create function public.set_on_deck_teams(p_comp uuid, p_teams int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets the on deck count' using errcode = '42501';
  end if;
  if p_teams is null or p_teams not between 1 and 10 then
    raise exception 'on deck is 1 to 10 teams' using errcode = '22023';
  end if;
  update public.competitions set on_deck_teams = p_teams where id = p_comp;
  perform public.write_audit('competitions.on_deck_teams', 'competition:' || p_comp, null,
    jsonb_build_object('teams', p_teams), null);
end
$$;

/** Is the event on: a run of its schedule within the last 12 hours or the next 36. */
create function public.event_is_on(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.competitions c
     where c.id = p_comp and c.status = 'open'
       and exists (select 1 from public.competition_schedule s
                    where s.competition_id = c.id and s.kind = 'run'
                      and s.starts_at between now() - interval '12 hours'
                                          and now() + interval '36 hours'))
$$;

/**
 * A team's next run in the live queue: its first run not yet scored, with how many unscored runs
 * of other teams come before it on the same table. Null when the team has nothing left to run.
 */
create function public.event_team_next(p_comp uuid, p_team uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with left_to_run as (
    select s.arena, s.slot, s.starts_at, s.run, s.team_id
      from public.competition_schedule s
     where s.competition_id = p_comp and s.kind = 'run' and s.team_id is not null
       and not exists (select 1 from public.competition_scores x
                        where x.competition_id = p_comp and x.team_id = s.team_id
                          and x.run = s.run)
  ), mine as (
    select * from left_to_run l where l.team_id = p_team
     order by l.starts_at, l.arena, l.slot limit 1
  )
  select jsonb_build_object(
      'arena', m.arena, 'slot', m.slot, 'run', m.run, 'planned', m.starts_at,
      'before', (select count(*)::int from left_to_run l
                  where l.arena = m.arena and l.team_id <> p_team
                    and (l.starts_at, l.slot) < (m.starts_at, m.slot)),
      'runs_left', (select count(*)::int from left_to_run l where l.team_id = p_team))
    from mine m
$$;

/** The learner's events that are on, each with the team's next slot (EV-80). */
create function public.my_events() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when public.current_learner() is null then null else coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'name', c.name, 'venue', c.venue, 'on_deck', c.on_deck_teams,
             'team', case when t.needs_check then null else t.name end,
             'next', public.event_team_next(c.id, t.id))
           order by c.name)
      from public.competition_team_members m
      join public.competitions c on c.id = m.competition_id
      join public.competition_teams t on t.id = m.team_id
     where m.learner_id = public.current_learner()
       and public.event_is_on(c.id)
       and public.can_see_competition(c.id)
       and public.event_module_on(c.id, 'event_my_event')), '[]'::jsonb) end
$$;

/**
 * One of the learner's events in full (EV-80, EV-83): the team's next slot, the whole programme of
 * runs for every table (with each team's category and whether its run is done), and the
 * organiser's other events on now that the learner may watch. Null unless the signed-in learner
 * is in a team of this event and My event is on for it.
 */
create function public.my_event(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_team uuid := public.my_competition_team(p_comp);
  v_board boolean;
begin
  if v_team is null or not public.can_see_competition(p_comp)
     or not public.event_module_on(p_comp, 'event_my_event')
     or not exists (select 1 from public.competitions c
                     where c.id = p_comp and c.status = 'open') then
    return null;
  end if;
  v_board := public.can_see_leaderboard(p_comp);
  return (select jsonb_build_object(
      'id', c.id, 'name', c.name, 'venue', c.venue, 'day_name', c.day_name,
      'on_deck', c.on_deck_teams, 'confirmed', c.results_confirmed_at is not null,
      'team', jsonb_build_object('id', t.id,
        'name', case when t.needs_check then null else t.name end,
        'category', public.team_category(t.id)),
      'next', public.event_team_next(c.id, t.id),
      'programme', public.event_module_on(c.id, 'event_programme'),
      'slots', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'arena', s.arena, 'slot', s.slot, 'kind', s.kind, 'run', s.run,
                 'planned', s.starts_at,
                 'mine', s.team_id is not distinct from t.id and s.team_id is not null,
                 'team', case when s.team_id is null or o.needs_check then null
                              when s.team_id = t.id or v_board then o.name end,
                 'category', case when s.team_id is not null then public.team_category(s.team_id) end,
                 'done', s.kind = 'run' and exists (
                   select 1 from public.competition_scores x
                    where x.competition_id = c.id and x.team_id = s.team_id and x.run = s.run))
               order by s.starts_at, s.arena, s.slot)
          from public.competition_schedule s
          left join public.competition_teams o on o.id = s.team_id
         where s.competition_id = c.id), '[]'::jsonb),
      'watch', coalesce((
        select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'venue', w.venue)
                 order by w.name)
          from public.competitions w
         where w.organisation_id = c.organisation_id and w.id <> c.id
           and public.event_is_on(w.id)
           and public.can_see_leaderboard(w.id)
           and public.event_module_on(w.id, 'event_follow')
           and not w.follow_ticket), '[]'::jsonb))
    from public.competitions c
    join public.competition_teams t on t.id = v_team
   where c.id = p_comp);
end
$$;

revoke all on function public.event_on_deck_teams(uuid), public.set_on_deck_teams(uuid, int),
  public.event_is_on(uuid), public.event_team_next(uuid, uuid), public.my_events(),
  public.my_event(uuid)
  from public, anon, authenticated;
grant execute on function public.event_on_deck_teams(uuid), public.set_on_deck_teams(uuid, int),
  public.my_events(), public.my_event(uuid)
  to authenticated;
