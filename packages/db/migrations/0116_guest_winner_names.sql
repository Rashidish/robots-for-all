-- Event builder EV-f part 3c (owner decision 2026-12-07; docs/specs/event-builder.md EV-27): the
-- winners' export carries guest members' names for the outside body. Names stay encrypted in the
-- database; the export says which members' names may be shared, and the certificate service opens
-- them on the organiser's device (guest_names, audited). A member's name is shared only when the
-- event asks for the names_to_outside_body consent and that member's consent is recorded at the
-- event's wording version; otherwise the name is left out and the export says so.

/** The seats of a guest team whose names may go to the outside body, in seat order. */
create function public.guest_shared_seats(p_team uuid) returns smallint[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.seat order by m.seat), '{}')
    from public.guest_teams g
    join public.competitions c on c.id = g.competition_id
    join public.guest_members m on m.team_id = g.id
   where g.id = p_team
     and coalesce(c.event_settings #> '{consents,kinds}', '[]'::jsonb) ? 'names_to_outside_body'
     and exists (
       select 1 from public.guest_consents x
        where x.member_id = m.id and x.kind = 'names_to_outside_body'
          and x.version = (c.event_settings #>> '{consents,wording_version}')::int)
$$;

create or replace function public.competition_event_exports(p_id uuid) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rules jsonb := public.competition_scoring_of(p_id);
  v_files jsonb;
  v_min int;
  v_stats jsonb;
  v_any_checked boolean;
  v_out jsonb;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the event''s organiser exports its records' using errcode = '42501';
  end if;
  select min_group into v_min from public.report_settings;
  v_files := coalesce(v_rules -> 'exports' -> 'files',
    '["team_list", "results", "winners", "judging_panel", "participation"]'::jsonb);
  select exists (select 1 from public.competition_teams t
                  where t.competition_id = p_id and t.checked_in is not null)
    into v_any_checked;

  -- Who took part: members of teams that arrived (every registered team before check-in starts).
  with came as (
    select t.id, public.team_category(t.id) as category
      from public.competition_teams t
     where t.competition_id = p_id
       and (not v_any_checked or t.checked_in in ('here', 'late'))
  ), people as (
    select c.category, l.gender, k.organisation_id::text as school
      from came c
      join public.competition_team_members m on m.team_id = c.id
      join public.learners l on l.id = m.learner_id
      left join public.competition_teams t on t.id = c.id
      left join public.classes k on k.id = t.class_id
    -- Guest teams' members (EV-f part 3): teams that came, counted by gender, never by name.
    union all
    select c.category, gm.gender, 'guest:' || lower(btrim(g.school))
      from came c
      join public.competition_teams t on t.id = c.id
      join public.guest_teams g on g.id = t.guest_team_id
      join public.guest_members gm on gm.team_id = g.id
  ), cats as (
    select category, count(*) as n,
           count(*) filter (where gender = 'female') as f,
           count(*) filter (where gender = 'male') as m
      from people group by category
  )
  select jsonb_build_object(
    'teams', (select count(*) from public.competition_teams t where t.competition_id = p_id),
    'teams_arrived', (select count(*) from came),
    'teams_passed_inspection', (select count(*) from public.competition_teams t
                                  where t.competition_id = p_id and t.inspection = 'passed'),
    'participants', (select case when count(*) >= v_min then count(*) end from people),
    'female', (select case when count(*) filter (where gender = 'female') >= v_min
                            and count(*) filter (where gender = 'male') >= v_min
                       then count(*) filter (where gender = 'female') end from people),
    'male', (select case when count(*) filter (where gender = 'female') >= v_min
                          and count(*) filter (where gender = 'male') >= v_min
                     then count(*) filter (where gender = 'male') end from people),
    'categories', (select count(distinct category) from came),
    'schools', (select count(distinct school) from people),
    'rounds_scored', (select count(distinct (s.team_id, s.run)) from public.competition_scores s
                       where s.competition_id = p_id),
    'judges', (select count(*) from public.competition_judges j where j.competition_id = p_id),
    'winners', (select count(distinct (a.bracket, a.place, coalesce(a.award_kind, ''),
                                       coalesce(a.award_name, ''), coalesce(a.team_name, '')))
                  from public.competition_awards a
                 where a.competition_id = p_id and a.revoked_at is null
                   and (a.place is not null or a.award_kind is not null))
               + (select count(*) from public.competition_guest_awards a
                   where a.competition_id = p_id and a.revoked_at is null
                     and (a.place is not null or a.award_kind is not null)),
    'by_category', coalesce((
      select jsonb_agg(jsonb_build_object(
               'category', category,
               'participants', case when n >= v_min then n end,
               'female', case when f >= v_min and m >= v_min then f end,
               'male', case when f >= v_min and m >= v_min then m end)
             order by category)
        from cats), '[]'::jsonb)
  ) into v_stats;

  select jsonb_build_object(
    'files', v_files,
    'min_group', v_min,
    'name', (select c.name from public.competitions c where c.id = p_id),
    'team_list', case when v_files ? 'team_list' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'team', t.name, 'category', public.team_category(t.id),
               'school', coalesce(o.name, g.school), 'class', k.name, 'walk_in', t.walk_in,
               'guest', t.guest_team_id is not null,
               'members', (select count(*) from public.competition_team_members m
                            where m.team_id = t.id)
                          + (select count(*) from public.guest_members gm where gm.team_id = g.id),
               'nicknames', coalesce((select string_agg(l.nickname, ', ' order by l.nickname)
                                        from public.competition_team_members m
                                        join public.learners l on l.id = m.learner_id
                                       where m.team_id = t.id), ''),
               'arrived', t.checked_in, 'inspection', t.inspection)
             order by lower(t.name))
        from public.competition_teams t
        left join public.classes k on k.id = t.class_id
        left join public.organisations o on o.id = k.organisation_id
        left join public.guest_teams g on g.id = t.guest_team_id
       where t.competition_id = p_id), '[]'::jsonb) end,
    'results', case when v_files ? 'results' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'place', r.place, 'team', public.shown_team_name(r.team_id),
               'category', public.team_category(r.team_id), 'value', r.value,
               'decided_by', r.decided_by)
             order by r.place)
        from public.qualifying_ranking(p_id) r), '[]'::jsonb) end,
    'winners', case when v_files ? 'winners' then coalesce((
      select jsonb_agg(w order by w ->> 'category', (w ->> 'place')::int nulls last, w ->> 'award')
        from (
          select jsonb_build_object(
                   'category', a.bracket, 'place', a.place,
                   'place_name', v_rules -> 'awards' -> 'place_names' ->> (a.place - 1),
                   'award', coalesce(a.award_name, a.award_kind),
                   'team', a.team_name,
                   'members', string_agg(l.nickname, ', ' order by l.nickname)) as w
            from public.competition_awards a
            join public.learners l on l.id = a.learner_id
           where a.competition_id = p_id and a.revoked_at is null
             and (a.place is not null or a.award_kind is not null)
           group by a.bracket, a.place, a.award_kind, a.award_name, a.team_name
          -- Guest teams (EV-f part 3b, 3c): the team, and the seats whose names may go to the
          -- outside body; the certificate service opens those names on the organiser's device.
          union all
          select jsonb_build_object(
                   'category', a.bracket, 'place', a.place,
                   'place_name', v_rules -> 'awards' -> 'place_names' ->> (a.place - 1),
                   'award', coalesce(a.award_name, a.award_kind),
                   'team', a.team_name, 'members', '', 'guest', true,
                   'guest_team', a.guest_team_id,
                   'shared', to_jsonb(public.guest_shared_seats(a.guest_team_id)))
            from public.competition_guest_awards a
           where a.competition_id = p_id and a.revoked_at is null
             and (a.place is not null or a.award_kind is not null)) x),
      '[]'::jsonb) end,
    'judging_panel', case when v_files ? 'judging_panel' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', coalesce(ad.display_name, '—'), 'roles', to_jsonb(j.roles),
               'head', j.head, 'panel', p.name)
             order by j.head desc, lower(coalesce(ad.display_name, '')))
        from public.competition_judges j
        left join public.adults ad on ad.user_id = j.user_id
        left join public.competition_panels p on p.id = j.panel_id
       where j.competition_id = p_id), '[]'::jsonb) end,
    'participation', case when v_files ? 'participation' then v_stats end,
    'report', coalesce((
      select jsonb_agg(jsonb_build_object(
               'heading', h ->> 'heading', 'fill', h ->> 'fill',
               'value', v_stats -> (h ->> 'fill'))
             order by n)
        from jsonb_array_elements(coalesce(v_rules -> 'exports' -> 'report', '[]'::jsonb))
             with ordinality as e(h, n)), '[]'::jsonb)
  ) into v_out;

  perform public.write_audit('competitions.export', 'competition:' || p_id, null,
    jsonb_build_object('files', v_files), null);
  return v_out;
end
$$;

revoke all on function public.guest_shared_seats(uuid) from public, anon, authenticated;
