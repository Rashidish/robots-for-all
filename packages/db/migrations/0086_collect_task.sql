-- Collect for a school task (submissions SUB-3b3; assessment FR-M7): in a one-phone classroom
-- the class's teacher or coach hands in a formal task for a learner or a group from Collect.
-- The hand-in belongs to the allocation, like a learner's own (0084): every learner must be one
-- the task is for, with a parent's agreement; no more files than the task asks for, and only the
-- kinds it asks for (begin_upload, 0084, already takes the teacher's Collect photos); "built and
-- working" counts as evidence. On time or late is decided by when the teacher recorded it (the
-- teacher's phone may be offline in class; a clock ahead of the server is refused), against the
-- latest due date in the group. The same rules as 0084 for handing in again: after the due date
-- only with a second opportunity, and never over work the teacher has authenticated. The class's
-- tasks now say which lesson each comes from, for the program on the teacher's phone.

create function public.collect_task(p_id text, p_allocation uuid, p_learners uuid[],
  p_recorded_at timestamptz, p_built_working boolean, p_items jsonb, p_files int)
returns table (version int, late boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_adult uuid := public.current_adult();
  a public.task_allocations;
  e jsonb;
  v_learner uuid;
  v_due timestamptz;
  v_latest timestamptz;
  v_reopened timestamptz;
  v_version int;
  v_late boolean;
  v_item jsonb;
  v_pos int := 0;
  v_max_files int;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if v_adult is null or a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teachers and coaches collect work' using errcode = '42501';
  end if;
  return query select s.version, s.late from public.submissions s where s.id = p_id;
  if found then return; end if;
  if not public.allocation_open(a) then raise exception 'This task isn''t open yet'; end if;
  if p_learners is null or cardinality(p_learners) not between 1 and 6
     or (select count(distinct x) from unnest(p_learners) x) <> cardinality(p_learners) then
    raise exception 'A hand-in is for 1 to 6 different learners';
  end if;
  if p_recorded_at is null or p_recorded_at > now() + interval '5 minutes' then
    raise exception 'The phone''s clock is ahead';
  end if;
  foreach v_learner in array p_learners loop
    if not public.allocation_has(a, v_learner)
       or not public.has_consent(v_learner, 'record')
       or not public.has_consent(v_learner, 'class', a.class_id) then
      raise exception 'Every learner must be one this task is for, with a parent''s agreement';
    end if;
    v_due := public.allocation_due(a, v_learner);
    v_latest := greatest(v_latest, v_due);
    select r.reopened_at into v_reopened from public.task_reopenings r
     where r.allocation_id = a.id and r.learner_id = v_learner;
    if exists (select 1 from public.submissions s
        where s.allocation_id = a.id and v_learner = any (s.learner_ids))
       and p_recorded_at > v_due then
      raise exception 'The due date has passed: give a second opportunity first';
    end if;
    if exists (select 1 from public.submissions s
        where s.allocation_id = a.id and v_learner = any (s.learner_ids)
          and s.locked_at is not null and (v_reopened is null or s.locked_at > v_reopened)) then
      raise exception 'This work has been authenticated: give a second opportunity first';
    end if;
  end loop;
  e := public.allocation_evidence(a, p_learners[1]);
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 8 then
    raise exception 'Too many items';
  end if;
  v_max_files := (case when e->>'code' = 'off' then 0 else 1 end)
    + coalesce((e->'photos'->>'max')::int, 0);
  if p_files is null or p_files < 0 or p_files > v_max_files then
    raise exception 'evidence: the files don''t match what the task asks for';
  end if;
  if jsonb_array_length(p_items) + p_files = 0 and p_built_working is null then
    raise exception 'Nothing to hand in';
  end if;

  select coalesce(max(s.version), 0) + 1 into v_version from public.submissions s
   where s.allocation_id = a.id and s.learner_ids && p_learners;
  v_late := p_recorded_at > v_latest;
  insert into public.submissions (id, context, context_ref, allocation_id, learner_ids,
      submitted_by_adult, class_id, built_working, version, files_expected, recorded_at, due_at,
      late)
    values (p_id, 'assignment', a.id::text, a.id, p_learners, v_adult, a.class_id,
      p_built_working, least(v_version, 100), p_files, p_recorded_at, v_latest, v_late);
  for v_item in select * from jsonb_array_elements(p_items) loop
    if v_item->>'type' = 'notes' and e->>'notes' <> 'off' then
      insert into public.submission_items (submission_id, type, position, prompt, body)
        values (p_id, 'notes', v_pos, v_item->>'prompt', v_item->>'body');
    elsif v_item->>'type' = 'answer_sheet' and e->>'answer_sheet' <> 'off' then
      insert into public.submission_items (submission_id, type, position, sheet_code)
        values (p_id, 'answer_sheet', v_pos, v_item->>'sheet_code');
    elsif v_item->>'type' in ('notes', 'answer_sheet') then
      raise exception 'evidence: the task doesn''t ask for %', v_item->>'type';
    else
      raise exception 'Files are sent to the files service';
    end if;
    v_pos := v_pos + 1;
  end loop;
  return query select least(v_version, 100), v_late;
end;
$$;
revoke all on function public.collect_task(text, uuid, uuid[], timestamptz, boolean, jsonb, int)
  from public, anon;
grant execute on function public.collect_task(text, uuid, uuid[], timestamptz, boolean, jsonb,
  int) to authenticated;

drop function public.class_formal_tasks(uuid);
create function public.class_formal_tasks(p_class uuid)
returns table (task_id uuid, year int, grade int, slot_id text, title text, version int,
  marks int, duration_minutes int, evidence jsonb, brief_published_at timestamptz,
  allocation_id uuid, mode public.allocation_mode, learners uuid[], groups jsonb,
  opens_at timestamptz, due_at timestamptz, is_open boolean, options jsonb, lesson_id text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select c.organisation_id into v_org from public.classes c where c.id = p_class;
  if v_org is null or not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher sees this' using errcode = '42501';
  end if;
  return query
    with approved as (
      select t.id, p.year, p.grade, t.slot_id, t.brief_published_at,
          public.task_approved(t.id) as v
        from public.assessment_tasks t
        join public.programmes p on p.id = t.programme_id
       where p.organisation_id = v_org
         and p.year >= extract(year from now() at time zone 'Africa/Johannesburg')::int)
    select ap.id, ap.year, ap.grade, ap.slot_id, ap.v->>'title', (ap.v->>'version')::int,
        (ap.v->>'marks')::int, (ap.v->>'duration_minutes')::int, ap.v->'evidence',
        ap.brief_published_at, a.id, a.mode, a.learners, a.groups, a.opens_at, a.due_at,
        coalesce(public.allocation_open(a), false),
        coalesce((select jsonb_agg(jsonb_build_object('learner_id', o.learner_id,
            'attainment', o.attainment, 'evidence', o.evidence))
          from public.task_learner_options o where o.allocation_id = a.id), '[]'::jsonb),
        ap.v->>'lesson_id'
      from approved ap
      left join public.task_allocations a on a.task_id = ap.id and a.class_id = p_class
     where ap.v is not null
     order by ap.year, ap.grade, ap.slot_id;
end
$$;
revoke all on function public.class_formal_tasks(uuid) from public, anon;
grant execute on function public.class_formal_tasks(uuid) to authenticated;
