-- Event builder EV-c part 2 (docs/specs/event-builder.md EV-10 to EV-12): the certificate service
-- chooses a guest team's id before registering it, so each encrypted name is bound to its team
-- and seat (a ciphertext copied to another team doesn't open); and the coach's view of a team's
-- members (seat, birth year and the consents recorded, never names) for recording consents.

drop function public.register_guest_team(uuid, text, jsonb, jsonb, bytea, int);

/**
 * Registers a guest team (the certificate service only, after encrypting the names; the coach is
 * the signed-in adult it checked). p_team: {name, school?, province?, robot_name?};
 * p_members: [{name_enc?, birth_year?}] in order; names as hex bytea. p_id is the team's id,
 * chosen by the service and bound into each name's encryption. Returns it.
 */
create function public.register_guest_team(p_id uuid, p_coach uuid, p_code text, p_team jsonb,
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
  -- Only the fields the template asks (EV-10): anything else is refused, not ignored.
  for m in select * from jsonb_array_elements(p_members) loop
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
    insert into public.guest_members (team_id, seat, name_enc, birth_year)
      values (v_team, i, decode(m ->> 'name_enc', 'hex'), (m ->> 'birth_year')::int);
  end loop;
  insert into public.audit_log (action, target, after, user_id)
    values ('events.guest_registered', 'competition:' || c.id,
      jsonb_build_object('team', v_team, 'members', v_n), p_coach);
  return v_team;
end
$$;


/** The coach's view of one team's members, the consents recorded and needed (no names). */
create function public.guest_team_members(p_team uuid)
returns table (id uuid, seat smallint, birth_year smallint, child boolean, consents jsonb,
  needed jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  g public.guest_teams;
  c public.competitions;
begin
  select * into g from public.guest_teams x where x.id = p_team;
  if g.id is null or g.coach_user_id <> auth.uid() then
    raise exception 'only the team''s coach sees its members' using errcode = '42501';
  end if;
  select * into c from public.competitions x where x.id = g.competition_id;
  return query
    select m.id, m.seat, m.birth_year,
           m.birth_year is null or c.event_year - m.birth_year < 18,
           coalesce((select jsonb_agg(x.kind order by x.kind) from public.guest_consents x
                      where x.member_id = m.id
                        and x.version = (c.event_settings #>> '{consents,wording_version}')::int),
                    '[]'::jsonb),
           coalesce(c.event_settings #> '{consents,kinds}', '[]'::jsonb)
      from public.guest_members m where m.team_id = p_team order by m.seat;
end
$$;

/** The organiser's view of an event's settings, year and guest registration code (EV-10). */
create function public.event_setup(p_id uuid)
returns table (template_id text, status text, settings jsonb, event_year smallint, guest_code text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.runs_competition(p_id) then
    raise exception 'only this competition''s organisers see its settings' using errcode = '42501';
  end if;
  return query
    select c.template_id, c.status, c.event_settings, c.event_year, c.guest_code
      from public.competitions c where c.id = p_id;
end
$$;

revoke all on function public.register_guest_team(uuid, uuid, text, jsonb, jsonb, bytea, int),
  public.guest_team_members(uuid), public.event_setup(uuid) from public, anon;
revoke all on function public.register_guest_team(uuid, uuid, text, jsonb, jsonb, bytea, int)
  from authenticated;
grant execute on function public.register_guest_team(uuid, uuid, text, jsonb, jsonb, bytea, int)
  to service_role;
grant execute on function public.guest_team_members(uuid), public.event_setup(uuid) to authenticated;

-- Guest teams' names count towards each name key version, so an old key isn't removed while a
-- guest team still uses it. They are not re-locked by the daily rotation: they are deleted 12 (at
-- most 24) months after the event, so an old key stays in NAME_KEYS until then (spec §7).
create or replace function public.name_key_counts()
returns table (key_version int, values_locked int)
language sql stable security definer
set search_path = ''
as $$
  select v, count(*)::int from (
    select certificate_name_key_version as v from public.learners
     where certificate_name_key_version is not null
    union all select certificate_name_key_version from public.pending_enrolments
    union all select parent_contact_key_version from public.pending_enrolments
    union all select confirm_token_key_version from public.pending_enrolments
     where confirm_token_key_version is not null
    union all select key_version from public.teacher_sace_numbers
    union all select key_version from public.admission_numbers
    union all select g.key_version from public.guest_teams g
      join public.guest_members m on m.team_id = g.id where m.name_enc is not null
    union all select key_version from public.guest_teams where coach_name_enc is not null
  ) k group by v order by v
$$;
