-- Formal tasks, part 1 (assessment spec §5.3, FR-T1, FR-T3, FR-T7, FR-T2 in part; ASM-4b1). A
-- task fills one slot of an approved programme: its title, CAPS codes, topic, marks, duration,
-- the learner brief, the memo (teachers only), a rubric from the library, the evidence it asks
-- for (submissions §3, the same shape as a lesson's), resources and the LoLT. The teacher submits
-- it for pre-moderation; the principal or a DH (not whoever saved it) approves it, which locks
-- it, or returns it with a note. Changing an approved task makes a new version (the approved one
-- is kept); it is approved again before it counts. AI task review (opt-in B) comes with ASM-8.
-- Allocation, opening a task and the learner's view come with ASM-4b2.

create type public.task_status as enum ('draft', 'submitted', 'approved');

create table public.assessment_tasks (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes (id) on delete cascade,
  slot_id text not null check (slot_id ~ '^t[1-4]-[a-z]+(-[a-z]+)*$'),
  version int not null default 1 check (version between 1 and 100),
  status public.task_status not null default 'draft',
  title text not null check (length(btrim(title)) between 3 and 120),
  caps_codes text[] not null default '{}'
    check (cardinality(caps_codes) <= 12
      and array_to_string(caps_codes, ',') ~ '^([CRD]\.[0-9]{1,2}(,[CRD]\.[0-9]{1,2})*)?$'),
  topic text not null check (length(btrim(topic)) between 3 and 120),
  -- Marks out of; null for an observation task.
  marks int check (marks is null or marks between 1 and 300),
  duration_minutes int not null check (duration_minutes between 5 and 600),
  -- What learners see before they start (FR-T4, ASM-4b2).
  brief text not null check (length(btrim(brief)) between 20 and 3000),
  -- The memo: the school's staff only, never learners.
  memo text check (memo is null or length(memo) <= 6000),
  rubric_id text check (rubric_id is null or rubric_id ~ '^[a-z]+(-[a-z]+)*$'),
  lesson_id text check (lesson_id is null or lesson_id ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$'),
  evidence jsonb not null,
  resources text check (resources is null or length(resources) <= 1000),
  language text not null check (language ~ '^[a-z]{2,3}$'),
  return_note text check (return_note is null or length(return_note) <= 300),
  saved_by uuid references auth.users (id) on delete set null,
  saved_at timestamptz not null default now(),
  submitted_at timestamptz,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  unique (programme_id, slot_id),
  check (marks is not null or rubric_id is not null)
);

-- Every approved version, kept as it was (the record of what learners were assessed on).
create table public.assessment_task_versions (
  task_id uuid not null references public.assessment_tasks (id) on delete cascade,
  version int not null,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz not null,
  task jsonb not null,
  primary key (task_id, version)
);

alter table public.assessment_tasks enable row level security;
alter table public.assessment_task_versions enable row level security;
revoke all on public.assessment_tasks, public.assessment_task_versions
  from public, anon, authenticated;

/** What a task asks learners to hand in: the shape of a lesson's evidence (submissions §3). */
create function public.task_evidence_ok(p jsonb) returns boolean
language sql immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
    and coalesce(p->>'code', '') in ('required', 'optional', 'off')
    and coalesce(p->>'notes', '') in ('required', 'optional', 'off')
    and coalesce(p->>'answer_sheet', '') in ('optional', 'off')
    and (p->'photos' is null or jsonb_typeof(p->'photos') = 'null' or (
      jsonb_typeof(p->'photos') = 'object'
      and coalesce(p->'photos'->>'min', '') ~ '^[0-5]$'
      and coalesce(p->'photos'->>'max', '') ~ '^[1-5]$'
      and (p->'photos'->>'min')::int <= (p->'photos'->>'max')::int))
    and (select count(*) from jsonb_object_keys(p) k
          where k not in ('code', 'photos', 'notes', 'answer_sheet')) = 0
    -- At least one thing to hand in, or paper only (a written test: evidence all off).
$$;

/**
 * A staff member writes or changes the task for a slot of an approved programme. Changing an
 * approved task starts the next version as a draft; a submitted one goes back to draft.
 */
create function public.save_task(p_programme uuid, p_slot text, p_title text, p_codes text[],
  p_topic text, p_marks int, p_duration int, p_brief text, p_memo text, p_rubric text,
  p_lesson text, p_evidence jsonb, p_resources text, p_language text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  p public.programmes;
  v public.assessment_tasks;
begin
  select * into p from public.programmes where id = p_programme;
  if p.id is null or not public.is_org_staff(p.organisation_id) then
    raise exception 'only the school''s staff write its tasks' using errcode = '42501';
  end if;
  if not public.formal_active(p.organisation_id) then
    raise exception 'the school is not enrolled for formal assessment' using errcode = '22023';
  end if;
  if p.status <> 'approved' or not exists (
      select 1 from jsonb_array_elements(p.approved_slots) s where s->>'id' = p_slot) then
    raise exception 'tasks fill a slot of an approved programme' using errcode = '22023';
  end if;
  if not public.task_evidence_ok(p_evidence) then
    raise exception 'the evidence asked for is not valid' using errcode = '22023';
  end if;
  select * into v from public.assessment_tasks
   where programme_id = p_programme and slot_id = p_slot for update;
  if v.id is null then
    insert into public.assessment_tasks (programme_id, slot_id, title, caps_codes, topic, marks,
        duration_minutes, brief, memo, rubric_id, lesson_id, evidence, resources, language,
        saved_by)
      values (p_programme, p_slot, btrim(p_title), coalesce(p_codes, '{}'), btrim(p_topic),
        p_marks, p_duration, btrim(p_brief), nullif(btrim(coalesce(p_memo, '')), ''),
        nullif(p_rubric, ''), nullif(p_lesson, ''), p_evidence,
        nullif(btrim(coalesce(p_resources, '')), ''), p_language, public.current_adult())
      returning * into v;
  else
    update public.assessment_tasks
       set title = btrim(p_title), caps_codes = coalesce(p_codes, '{}'), topic = btrim(p_topic),
           marks = p_marks, duration_minutes = p_duration, brief = btrim(p_brief),
           memo = nullif(btrim(coalesce(p_memo, '')), ''), rubric_id = nullif(p_rubric, ''),
           lesson_id = nullif(p_lesson, ''), evidence = p_evidence,
           resources = nullif(btrim(coalesce(p_resources, '')), ''), language = p_language,
           saved_by = public.current_adult(), saved_at = now(),
           version = case when status = 'approved' then version + 1 else version end,
           status = 'draft'
     where id = v.id
     returning * into v;
  end if;
  perform public.write_audit('assessment.task_save', v.id::text, null,
    jsonb_build_object('programme_id', p_programme, 'slot', p_slot, 'version', v.version), null);
  return v.id;
end
$$;
revoke all on function public.save_task(uuid, text, text, text[], text, int, int, text, text,
  text, text, jsonb, text, text) from public, anon;
grant execute on function public.save_task(uuid, text, text, text[], text, int, int, text, text,
  text, text, jsonb, text, text) to authenticated;

/** The teacher submits a draft task for pre-moderation (FR-T3). */
create function public.submit_task(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.assessment_tasks;
  v_org uuid;
begin
  select * into v from public.assessment_tasks where id = p_id for update;
  select p.organisation_id into v_org from public.programmes p where p.id = v.programme_id;
  if v.id is null or not public.is_org_staff(v_org) then
    raise exception 'only the school''s staff submit its tasks' using errcode = '42501';
  end if;
  if v.status <> 'draft' or not public.formal_active(v_org) then
    raise exception 'only a draft task can be submitted' using errcode = '22023';
  end if;
  update public.assessment_tasks set status = 'submitted', submitted_at = now(), return_note = null
   where id = p_id;
  perform public.write_audit('assessment.task_submit', p_id::text, null,
    jsonb_build_object('version', v.version), null);
end
$$;
revoke all on function public.submit_task(uuid) from public, anon;
grant execute on function public.submit_task(uuid) to authenticated;

/**
 * Pre-moderation by people (FR-T3): the principal or a DH who didn't save it approves the task
 * (locked; this version kept) or returns it with a note.
 */
create function public.moderate_task(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.assessment_tasks;
  v_org uuid;
begin
  select * into v from public.assessment_tasks where id = p_id for update;
  select p.organisation_id into v_org from public.programmes p where p.id = v.programme_id;
  if v.id is null or not public.is_smt(v_org) then
    raise exception 'only the principal or a Departmental Head moderates tasks'
      using errcode = '42501';
  end if;
  if v.status <> 'submitted' or not public.formal_active(v_org) then
    raise exception 'nothing to moderate' using errcode = '22023';
  end if;
  if v.saved_by = public.current_adult() then
    raise exception 'someone else moderates a task you wrote' using errcode = '42501';
  end if;
  if p_approve then
    update public.assessment_tasks
       set status = 'approved', approved_by = public.current_adult(), approved_at = now(),
           return_note = null
     where id = p_id
     returning * into v;
    insert into public.assessment_task_versions (task_id, version, approved_by, approved_at, task)
      values (v.id, v.version, v.approved_by, v.approved_at,
        to_jsonb(v) - 'return_note' - 'saved_by' - 'approved_by');
  else
    if length(btrim(coalesce(p_note, ''))) not between 3 and 300 then
      raise exception 'say what to change (3 to 300 characters)' using errcode = '22023';
    end if;
    update public.assessment_tasks set status = 'draft', return_note = btrim(p_note)
     where id = p_id;
  end if;
  perform public.write_audit(
    case when p_approve then 'assessment.task_approve' else 'assessment.task_return' end,
    p_id::text, null, jsonb_build_object('version', v.version), null);
end
$$;
revoke all on function public.moderate_task(uuid, boolean, text) from public, anon;
grant execute on function public.moderate_task(uuid, boolean, text) to authenticated;

/** A programme's tasks, for the school's staff (the memo included: staff only). */
create function public.programme_tasks(p_programme uuid)
returns table (id uuid, slot_id text, version int, status public.task_status, title text,
  caps_codes text[], topic text, marks int, duration_minutes int, brief text, memo text,
  rubric_id text, lesson_id text, evidence jsonb, resources text, language text,
  return_note text, saved_by_code text, saved_at timestamptz, submitted_at timestamptz,
  approved_by_code text, approved_at timestamptz, approved_versions int, i_saved boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select p.organisation_id into v_org from public.programmes p where p.id = p_programme;
  if v_org is null or not public.is_org_staff(v_org) then
    raise exception 'only the school''s staff see this' using errcode = '42501';
  end if;
  return query
    select t.id, t.slot_id, t.version, t.status, t.title, t.caps_codes, t.topic, t.marks,
        t.duration_minutes, t.brief, t.memo, t.rubric_id, t.lesson_id, t.evidence, t.resources,
        t.language, t.return_note, sa.staff_code, t.saved_at, t.submitted_at, ap.staff_code,
        t.approved_at,
        (select count(*)::int from public.assessment_task_versions tv where tv.task_id = t.id),
        t.saved_by = public.current_adult()
      from public.assessment_tasks t
      left join public.adults sa on sa.user_id = t.saved_by
      left join public.adults ap on ap.user_id = t.approved_by
     where t.programme_id = p_programme
     order by t.slot_id;
end
$$;
revoke all on function public.programme_tasks(uuid) from public, anon;
grant execute on function public.programme_tasks(uuid) to authenticated;
