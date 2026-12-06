-- Event builder EV-e part 2a (docs/specs/event-builder.md EV-13 to EV-16): a template's event-day
-- rules reach event day. A template's recorded scoring (migration 0107) now also carries, for
-- every format, its inspection checklist (inspection version 2), badges, practice slots and
-- boards. The checklist is checked here: yes/no items must be yes and measurements within their
-- limits for a robot to pass, only the items that fail a robot stop it, and a robot is inspected
-- at most the template's number of times (the last one is passed or failed). Templates without a
-- checklist keep today's six items (migration 0052).

alter table public.competition_teams
  add column inspection_attempt smallint not null default 0 check (inspection_attempt between 0 and 20);

/** A template's scoring and event-day rules are recorded for every format (sheets for missions). */
create or replace function public.record_event_template(p_id text, p_version int,
  p_format public.competition_format, p_available boolean, p_scoring jsonb default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('competition_manager') then
    raise exception 'only competition managers publish event templates' using errcode = '42501';
  end if;
  insert into public.event_templates (id, version, format, available, recorded_by, scoring)
    values (p_id, p_version, p_format, p_available, auth.uid(), p_scoring)
    on conflict (id, version) do update
      set available = excluded.available, recorded_at = now(), recorded_by = excluded.recorded_by,
          scoring = coalesce(public.event_templates.scoring, excluded.scoring)
      where public.event_templates.format = excluded.format;
  if not found then
    raise exception 'that template version runs as another format' using errcode = '22023';
  end if;
  perform public.write_audit('events.template_' || case when p_available then 'published'
    else 'withdrawn' end, 'event_template:' || p_id,
    null, jsonb_build_object('version', p_version, 'format', p_format), null);
end
$$;

/** Is one checklist answer within the item's rules (packages/events itemOk does the same)? */
create function public.inspection_item_ok(p_item jsonb, p_answer jsonb) returns boolean
language sql immutable
set search_path = ''
as $$
  select case
    when p_answer is null or jsonb_typeof(p_answer) = 'null' then false
    when p_item ->> 'kind' = 'yes_no' then p_answer = 'true'::jsonb
    when jsonb_typeof(p_answer) <> 'number' then false
    else (p_item -> 'min' is null or (p_answer #>> '{}')::numeric >= (p_item ->> 'min')::numeric)
     and (p_item -> 'max' is null or (p_answer #>> '{}')::numeric <= (p_item ->> 'max')::numeric)
  end
$$;

create or replace function public.inspect_robot(p_team uuid, p_result text, p_checks jsonb,
  p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  v_missing int;
  v_list jsonb;
  v_attempt int;
begin
  select competition_id, inspection_attempt + 1 into v_comp, v_attempt
    from public.competition_teams where id = p_team;
  if v_comp is null or not public.runs_event_day(v_comp) then
    raise exception 'only the event''s organisers and judges inspect robots' using errcode = '42501';
  end if;
  if p_result not in ('passed', 'fix', 'failed') then
    raise exception 'passed, fix or failed' using errcode = '22023';
  end if;
  if p_result <> 'passed' and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'say what to fix' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_checks, '{}'::jsonb)) <> 'object' then
    raise exception 'the checklist''s answers, item by item' using errcode = '22023';
  end if;
  v_list := public.competition_scoring_of(v_comp) -> 'inspection';

  if v_list is null then
    -- Today's six items.
    select count(*) into v_missing from unnest(public.inspection_items()) i
     where coalesce((p_checks ->> i)::boolean, false) is not true;
    if p_result = 'passed' and v_missing > 0 then
      raise exception 'tick every item for the robot to pass' using errcode = '22023';
    end if;
    update public.competition_teams
       set inspection = p_result,
           inspection_checks = (select jsonb_object_agg(i, coalesce((p_checks ->> i)::boolean, false))
                                  from unnest(public.inspection_items()) i),
           inspection_reason = case when p_result = 'passed' then null else btrim(p_reason) end,
           inspection_attempt = v_attempt,
           inspected_at = now(), inspected_by = public.current_adult()
     where id = p_team;
    return;
  end if;

  -- The template's checklist (EV-14).
  if exists (select 1 from jsonb_object_keys(coalesce(p_checks, '{}'::jsonb)) k
              where not exists (select 1 from jsonb_array_elements(v_list -> 'items') i
                                 where i ->> 'id' = k)) then
    raise exception 'that item isn''t on this event''s checklist' using errcode = '22023';
  end if;
  if p_result = 'passed' and exists (
       select 1 from jsonb_array_elements(v_list -> 'items') i
        where (i ->> 'fails')::boolean and not public.inspection_item_ok(i, p_checks -> (i ->> 'id'))) then
    raise exception 'a robot passes once every item that fails it is right' using errcode = '22023';
  end if;
  if p_result = 'fix' and v_attempt >= coalesce((v_list ->> 'attempts')::int, 1) then
    raise exception 'that was the last inspection: the robot passes or fails' using errcode = '22023';
  end if;
  update public.competition_teams
     set inspection = p_result,
         inspection_checks = (select coalesce(jsonb_object_agg(i ->> 'id', p_checks -> (i ->> 'id')),
                                              '{}'::jsonb)
                                from jsonb_array_elements(v_list -> 'items') i
                               where p_checks ? (i ->> 'id')),
         inspection_reason = case when p_result = 'passed' then null else btrim(p_reason) end,
         inspection_attempt = v_attempt,
         inspected_at = now(), inspected_by = public.current_adult()
   where id = p_team;
end
$$;

-- Event day also brings the template's rules (checklist, badges, practice, boards, rounds) and each
-- team's inspection attempt.
create or replace function public.competition_event_day(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rules jsonb := public.competition_scoring_of(p_id);
begin
  if not public.runs_event_day(p_id) then
    raise exception 'only the event''s organisers and judges see event day' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'id', c.id, 'name', c.name, 'format', c.format, 'walk_ins', c.walk_ins,
      'tables', c.tables, 'cycle_seconds', c.cycle_seconds,
      'organiser', public.confirms_results(p_id),
      'items', to_jsonb(public.inspection_items()),
      'rules', jsonb_build_object(
        'inspection', v_rules -> 'inspection', 'accreditation', v_rules -> 'accreditation',
        'practice', v_rules -> 'practice', 'boards', v_rules -> 'boards',
        'qualifying', v_rules -> 'qualifying'),
      'teams', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', t.id, 'name', t.name, 'class', k.name, 'walk_in', t.walk_in,
                 'members', coalesce((select jsonb_agg(l.nickname order by l.nickname)
                               from public.competition_team_members m
                               join public.learners l on l.id = m.learner_id
                              where m.team_id = t.id), '[]'::jsonb),
                 'checked_in', t.checked_in, 'inspection', t.inspection,
                 'checks', t.inspection_checks, 'reason', t.inspection_reason,
                 'attempt', t.inspection_attempt)
               order by lower(t.name))
          from public.competition_teams t
          left join public.classes k on k.id = t.class_id
         where t.competition_id = p_id), '[]'::jsonb),
      'schedule', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'arena', s.arena, 'slot', s.slot, 'starts_at', s.starts_at, 'kind', s.kind,
                 'team', s.team_id, 'run', s.run)
               order by s.arena, s.slot)
          from public.competition_schedule s where s.competition_id = p_id), '[]'::jsonb))
      from public.competitions c where c.id = p_id
  );
end
$$;

revoke all on function public.inspection_item_ok(jsonb, jsonb) from public, anon, authenticated;
