-- Formal tasks, part 3 (assessment spec §5.3, FR-T2; ASM-4b3): the school's own rubrics and
-- checklists, started from the library (CAPS Annexure B, the observation checklist, the robotics
-- project rubric) and changed in the school's words. A task uses a library rubric or one of the
-- school's own. A school rubric that a submitted or approved task uses is locked, so what
-- learners were assessed on never changes; copy it to change it.

create table public.school_rubrics (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  kind text not null check (kind in ('rubric', 'checklist')),
  title text not null check (length(btrim(title)) between 3 and 120),
  -- The library rubric it started from (content/assessment-packs/rubrics/<id>.json), if any.
  based_on text check (based_on is null or based_on ~ '^[a-z]+(-[a-z]+)*$'),
  -- [{ name, levels: [4 level descriptions, lowest first] }] (a checklist has no levels).
  criteria jsonb not null,
  language text not null check (language ~ '^[a-z]{2,3}$'),
  saved_by uuid references auth.users (id) on delete set null,
  saved_at timestamptz not null default now()
);
alter table public.school_rubrics enable row level security;
revoke all on public.school_rubrics from public, anon, authenticated;

alter table public.assessment_tasks
  add column school_rubric_id uuid references public.school_rubrics (id) on delete restrict;
alter table public.assessment_tasks drop constraint assessment_tasks_check;
alter table public.assessment_tasks add constraint assessment_tasks_marks_or_rubric
  check (marks is not null or rubric_id is not null or school_rubric_id is not null);
alter table public.assessment_tasks add constraint assessment_tasks_one_rubric
  check (rubric_id is null or school_rubric_id is null);

/** 2 to 8 criteria, each named; a rubric's have 4 levels, a checklist's none. */
create function public.school_rubric_ok(p_kind text, p jsonb) returns boolean
language sql immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) between 2 and 8
    and not exists (select 1 from jsonb_array_elements(p) c
      where jsonb_typeof(c) <> 'object'
         or (select count(*) from jsonb_object_keys(c) k where k not in ('name', 'levels')) > 0
         or jsonb_typeof(c->'name') <> 'string'
         or length(btrim(c->>'name')) not between 2 and 200
         or jsonb_typeof(c->'levels') <> 'array'
         or jsonb_array_length(c->'levels') <> case when p_kind = 'rubric' then 4 else 0 end
         or exists (select 1 from jsonb_array_elements(c->'levels') l
           where jsonb_typeof(l) <> 'string' or length(btrim(l #>> '{}')) not between 2 and 300))
$$;
alter table public.school_rubrics add constraint school_rubrics_criteria_ok
  check (public.school_rubric_ok(kind, criteria));

/** In use by a task that is submitted, approved or was ever approved: locked. */
create function public.school_rubric_locked(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.assessment_tasks t
    where t.school_rubric_id = p_id
      and (t.status <> 'draft'
        or exists (select 1 from public.assessment_task_versions v where v.task_id = t.id)))
$$;
revoke all on function public.school_rubric_locked(uuid) from public, anon, authenticated;

/** The school's staff save a rubric or checklist (a new one when p_id is null). */
create function public.save_school_rubric(p_org uuid, p_id uuid, p_kind text, p_title text,
  p_based_on text, p_criteria jsonb, p_language text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only the school''s staff keep its rubrics' using errcode = '42501';
  end if;
  if not public.formal_active(p_org) then
    raise exception 'the school is not enrolled for formal assessment' using errcode = '22023';
  end if;
  if p_kind not in ('rubric', 'checklist') or not public.school_rubric_ok(p_kind, p_criteria) then
    raise exception 'a rubric needs 2 to 8 criteria with 4 levels each (a checklist, none)'
      using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.school_rubrics (organisation_id, kind, title, based_on, criteria, language,
        saved_by)
      values (p_org, p_kind, btrim(p_title), nullif(p_based_on, ''), p_criteria, p_language,
        public.current_adult())
      returning id into v_id;
  else
    if public.school_rubric_locked(p_id) then
      raise exception 'a task uses this rubric: copy it to change it' using errcode = '22023';
    end if;
    update public.school_rubrics
       set kind = p_kind, title = btrim(p_title), based_on = nullif(p_based_on, ''),
           criteria = p_criteria, language = p_language, saved_by = public.current_adult(),
           saved_at = now()
     where id = p_id and organisation_id = p_org
     returning id into v_id;
    if v_id is null then
      raise exception 'no such rubric at this school' using errcode = '22023';
    end if;
  end if;
  perform public.write_audit('assessment.rubric_save', v_id::text, null,
    jsonb_build_object('org', p_org, 'kind', p_kind, 'based_on', p_based_on), null);
  return v_id;
end
$$;
revoke all on function public.save_school_rubric(uuid, uuid, text, text, text, jsonb, text)
  from public, anon;
grant execute on function public.save_school_rubric(uuid, uuid, text, text, text, jsonb, text)
  to authenticated;

/** The school's staff delete a rubric no task uses. */
create function public.delete_school_rubric(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organisation_id into v_org from public.school_rubrics where id = p_id;
  if v_org is null or not public.is_org_staff(v_org) then
    raise exception 'only the school''s staff keep its rubrics' using errcode = '42501';
  end if;
  if exists (select 1 from public.assessment_tasks t where t.school_rubric_id = p_id) then
    raise exception 'a task uses this rubric' using errcode = '22023';
  end if;
  delete from public.school_rubrics where id = p_id;
  perform public.write_audit('assessment.rubric_delete', p_id::text, null, null, null);
end
$$;
revoke all on function public.delete_school_rubric(uuid) from public, anon;
grant execute on function public.delete_school_rubric(uuid) to authenticated;

/** The school's rubrics, for its staff. */
create function public.school_rubrics(p_org uuid)
returns table (id uuid, kind text, title text, based_on text, criteria jsonb, language text,
  saved_by_code text, saved_at timestamptz, locked boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only the school''s staff see this' using errcode = '42501';
  end if;
  return query
    select r.id, r.kind, r.title, r.based_on, r.criteria, r.language, a.staff_code, r.saved_at,
        public.school_rubric_locked(r.id)
      from public.school_rubrics r
      left join public.adults a on a.user_id = r.saved_by
     where r.organisation_id = p_org
     order by r.title, r.kind;
end
$$;
revoke all on function public.school_rubrics(uuid) from public, anon;
grant execute on function public.school_rubrics(uuid) to authenticated;

drop function public.save_task(uuid, text, text, text[], text, int, int, text, text, text, text,
  jsonb, text, text);

/**
 * A staff member writes or changes the task for a slot of an approved programme. Changing an
 * approved task starts the next version as a draft; a submitted one goes back to draft.
 */
create function public.save_task(p_programme uuid, p_slot text, p_title text, p_codes text[],
  p_topic text, p_marks int, p_duration int, p_brief text, p_memo text, p_rubric text,
  p_lesson text, p_evidence jsonb, p_resources text, p_language text,
  p_school_rubric uuid default null) returns uuid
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
  if p_school_rubric is not null and (nullif(p_rubric, '') is not null or not exists (
      select 1 from public.school_rubrics r
       where r.id = p_school_rubric and r.organisation_id = p.organisation_id)) then
    raise exception 'one rubric: the library''s or one of the school''s own'
      using errcode = '22023';
  end if;
  if not public.task_evidence_ok(p_evidence) then
    raise exception 'the evidence asked for is not valid' using errcode = '22023';
  end if;
  select * into v from public.assessment_tasks
   where programme_id = p_programme and slot_id = p_slot for update;
  if v.id is null then
    insert into public.assessment_tasks (programme_id, slot_id, title, caps_codes, topic, marks,
        duration_minutes, brief, memo, rubric_id, lesson_id, evidence, resources, language,
        saved_by, school_rubric_id)
      values (p_programme, p_slot, btrim(p_title), coalesce(p_codes, '{}'), btrim(p_topic),
        p_marks, p_duration, btrim(p_brief), nullif(btrim(coalesce(p_memo, '')), ''),
        nullif(p_rubric, ''), nullif(p_lesson, ''), p_evidence,
        nullif(btrim(coalesce(p_resources, '')), ''), p_language, public.current_adult(),
        p_school_rubric)
      returning * into v;
  else
    update public.assessment_tasks
       set title = btrim(p_title), caps_codes = coalesce(p_codes, '{}'), topic = btrim(p_topic),
           marks = p_marks, duration_minutes = p_duration, brief = btrim(p_brief),
           memo = nullif(btrim(coalesce(p_memo, '')), ''), rubric_id = nullif(p_rubric, ''),
           lesson_id = nullif(p_lesson, ''), evidence = p_evidence,
           resources = nullif(btrim(coalesce(p_resources, '')), ''), language = p_language,
           school_rubric_id = p_school_rubric,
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
  text, text, jsonb, text, text, uuid) from public, anon;
grant execute on function public.save_task(uuid, text, text, text[], text, int, int, text, text,
  text, text, jsonb, text, text, uuid) to authenticated;

drop function public.programme_tasks(uuid);

/** A programme's tasks, for the school's staff (the memo included: staff only), with the
 * school's own rubric if the task uses one. */
create function public.programme_tasks(p_programme uuid)
returns table (id uuid, slot_id text, version int, status public.task_status, title text,
  caps_codes text[], topic text, marks int, duration_minutes int, brief text, memo text,
  rubric_id text, lesson_id text, evidence jsonb, resources text, language text,
  return_note text, saved_by_code text, saved_at timestamptz, submitted_at timestamptz,
  approved_by_code text, approved_at timestamptz, approved_versions int, i_saved boolean,
  brief_published_at timestamptz, school_rubric_id uuid)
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
        t.saved_by = public.current_adult(), t.brief_published_at, t.school_rubric_id
      from public.assessment_tasks t
      left join public.adults sa on sa.user_id = t.saved_by
      left join public.adults ap on ap.user_id = t.approved_by
     where t.programme_id = p_programme
     order by t.slot_id;
end
$$;
revoke all on function public.programme_tasks(uuid) from public, anon;
grant execute on function public.programme_tasks(uuid) to authenticated;
