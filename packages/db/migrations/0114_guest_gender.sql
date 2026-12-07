-- Event builder EV-f part 3a (owner decision 2026-12-07; docs/specs/event-builder.md EV-27): guest
-- registration records each member's gender, female or male, always (not a template field), beside
-- the name and birth year the template asks for; the exports count approved guest teams and their
-- members' gender with the platform teams, under the same minimum group size. Guest members are
-- counted only: no name, birth year or gender of one member is ever exported.

alter table public.guest_members
  add column gender public.gender;

create or replace function public.register_guest_team(p_id uuid, p_coach uuid, p_code text, p_team jsonb,
  p_members jsonb, p_coach_name_enc bytea, p_key_version int)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_reg jsonb;
  v_fields text[];
  v_n int := jsonb_array_length(coalesce(p_members, '[]'::jsonb));
  v_years int[];
  v_category text;
  v_team uuid;
  v_status text;
  m jsonb;
  i int := 0;
begin
  perform public.guest_switch_check();
  select * into c from public.competitions
   where guest_code = upper(btrim(p_code)) and status = 'open' and hidden_at is null;
  if c.id is null then
    raise exception 'this registration link is not open' using errcode = '22023';
  end if;
  v_reg := c.event_settings -> 'registration';
  if not coalesce((v_reg ->> 'guest_teams')::boolean, false) then
    raise exception 'this event doesn''t take guest teams' using errcode = '22023';
  end if;
  if now() > c.closes_at - make_interval(days => coalesce((v_reg ->> 'deadline_days')::int, 0)) then
    raise exception 'registration has closed' using errcode = '22023';
  end if;
  select array_agg(f) into v_fields from jsonb_array_elements_text(v_reg -> 'fields') f;
  if v_n < (v_reg ->> 'team_min')::int or v_n > least((v_reg ->> 'team_max')::int, 8) then
    raise exception 'a team here has % to % members', v_reg ->> 'team_min', v_reg ->> 'team_max'
      using errcode = '22023';
  end if;
  if (select count(*) from public.guest_teams g
       where g.competition_id = c.id and g.status in ('waiting', 'approved'))
     >= (v_reg ->> 'max_teams')::int then
    raise exception 'this event is full' using errcode = '22023';
  end if;
  -- Only the fields the template asks (EV-10): anything else is refused, not ignored. Gender is
  -- always asked (owner decision 2026-12-07): female or male, for the participation counts.
  for m in select * from jsonb_array_elements(p_members) loop
    if coalesce(m ->> 'gender', '') not in ('female', 'male') then
      raise exception 'each member''s gender is female or male' using errcode = '22023';
    end if;
    if (m ? 'name_enc') <> ('member_names' = any(v_fields))
       or (m ? 'birth_year') <> ('birth_year' = any(v_fields)) then
      raise exception 'each member gives exactly the fields this event asks' using errcode = '22023';
    end if;
  end loop;
  if (p_team ? 'school') <> ('school' = any(v_fields))
     or (p_team ? 'province') <> ('province' = any(v_fields))
     or (p_team ? 'robot_name') <> ('robot_name' = any(v_fields))
     or (p_coach_name_enc is not null) <> ('coach_name' = any(v_fields)) then
    raise exception 'the team gives exactly the fields this event asks' using errcode = '22023';
  end if;
  select array_agg((x ->> 'birth_year')::int) into v_years from jsonb_array_elements(p_members) x;
  if c.event_settings ? 'categories' then
    v_category := public.guest_category(c.event_settings, c.event_year, v_years);
    if v_category is null then
      raise exception 'no category fits this team (its oldest member decides)' using errcode = '22023';
    end if;
  end if;
  v_status := case when coalesce((v_reg ->> 'approval')::boolean, true) then 'waiting' else 'approved' end;
  insert into public.guest_teams (id, competition_id, name, category, school, province, robot_name,
      coach_user_id, coach_name_enc, key_version, status, needs_check, delete_after)
    values (p_id, c.id, btrim(p_team ->> 'name'), v_category, nullif(btrim(p_team ->> 'school'), ''),
      p_team ->> 'province', nullif(btrim(p_team ->> 'robot_name'), ''), p_coach,
      p_coach_name_enc, p_key_version, v_status,
      public.words_flagged(p_team ->> 'name') or public.words_flagged(p_team ->> 'robot_name'),
      (greatest(c.closes_at, now()) + interval '12 months')::date)
    returning id into v_team;
  for m in select * from jsonb_array_elements(p_members) loop
    i := i + 1;
    insert into public.guest_members (team_id, seat, name_enc, birth_year, gender)
      values (v_team, i, decode(m ->> 'name_enc', 'hex'), (m ->> 'birth_year')::int,
        (m ->> 'gender')::public.gender);
  end loop;
  insert into public.audit_log (action, target, after, user_id)
    values ('events.guest_registered', 'competition:' || c.id,
      jsonb_build_object('team', v_team, 'members', v_n), p_coach);
  return v_team;
end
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
    -- Guest teams' members (EV-f part 3): approved teams, counted by gender, never by name.
    union all
    select g.category, gm.gender, 'guest:' || lower(btrim(g.school))
      from public.guest_teams g
      join public.guest_members gm on gm.team_id = g.id
     where g.competition_id = p_id and g.status = 'approved'
  ), cats as (
    select category, count(*) as n,
           count(*) filter (where gender = 'female') as f,
           count(*) filter (where gender = 'male') as m
      from people group by category
  )
  select jsonb_build_object(
    'teams', (select count(*) from public.competition_teams t where t.competition_id = p_id)
             + (select count(*) from public.guest_teams g
                 where g.competition_id = p_id and g.status = 'approved'),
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
