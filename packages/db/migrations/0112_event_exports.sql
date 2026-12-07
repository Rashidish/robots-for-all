-- Event builder EV-f part 2 (docs/specs/event-builder.md EV-27): the organiser's exports after an
-- event. The registered team list, results, winners, judging panel and participation counts (with
-- gender), and the post-event report: the outside body's headings, each filled from one count.
-- Only the event's organiser (or, for an official event, a competition manager) exports; every
-- export is written to the audit log. Counts of people follow impact reporting's minimum group
-- size (report_settings.min_group, at least 10): a smaller count is withheld (null), and gender
-- counts are withheld together so one can't be worked out from the others. Learners appear by
-- nickname only; guest teams' names stay with the certificate service and the guest_teams switch.

/** The event's category for a team: its confirmed bracket, else its oldest member's grade band. */
create function public.team_category(p_team uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select a.bracket from public.competition_awards a
       join public.competition_team_members m
         on m.learner_id = a.learner_id and m.competition_id = a.competition_id
      where m.team_id = p_team and a.revoked_at is null
      limit 1),
    (select public.grade_bracket(max(l.grade)) from public.competition_team_members m
       join public.learners l on l.id = m.learner_id where m.team_id = p_team))
$$;

create function public.competition_event_exports(p_id uuid) returns jsonb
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
    select c.category, l.gender, k.organisation_id
      from came c
      join public.competition_team_members m on m.team_id = c.id
      join public.learners l on l.id = m.learner_id
      left join public.competition_teams t on t.id = c.id
      left join public.classes k on k.id = t.class_id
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
    'schools', (select count(distinct organisation_id) from people),
    'rounds_scored', (select count(distinct (s.team_id, s.run)) from public.competition_scores s
                       where s.competition_id = p_id),
    'judges', (select count(*) from public.competition_judges j where j.competition_id = p_id),
    'winners', (select count(distinct (a.bracket, a.place, coalesce(a.award_kind, ''),
                                       coalesce(a.award_name, ''), coalesce(a.team_name, '')))
                  from public.competition_awards a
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
               'school', o.name, 'class', k.name, 'walk_in', t.walk_in,
               'members', (select count(*) from public.competition_team_members m
                            where m.team_id = t.id),
               'nicknames', coalesce((select string_agg(l.nickname, ', ' order by l.nickname)
                                        from public.competition_team_members m
                                        join public.learners l on l.id = m.learner_id
                                       where m.team_id = t.id), ''),
               'arrived', t.checked_in, 'inspection', t.inspection)
             order by lower(t.name))
        from public.competition_teams t
        left join public.classes k on k.id = t.class_id
        left join public.organisations o on o.id = k.organisation_id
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
           group by a.bracket, a.place, a.award_kind, a.award_name, a.team_name) x),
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

revoke all on function public.team_category(uuid), public.competition_event_exports(uuid)
  from public, anon, authenticated;
grant execute on function public.competition_event_exports(uuid) to authenticated;
