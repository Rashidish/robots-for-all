-- The teacher file (assessment ASM-6d; FR-F2, FR-F3, R7): everything a class's formal assessment
-- file holds, in one call, so the phone can keep it and print it offline: the assessment plan
-- (the approved programme), the teaching plan (each task's week, lesson and CAPS codes), the
-- approved tasks with memos, evidence requirements and resources, each learner's result by
-- Learner ID, intervention notes, pre-moderation (who approved each task) and moderation reports
-- of every layer, and the school's current opt-in record. Learner IDs only: the record sheet with
-- full names stays with the certificate service (ASM-6b2). For the class's staff and the SMT.

/** Support given to a learner (NPA 22): what was done, never a diagnosis or medical detail. */
create table public.intervention_notes (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  note text not null check (length(btrim(note)) between 3 and 500),
  written_by uuid references auth.users (id) on delete set null,
  staff_code text not null,
  written_at timestamptz not null default now()
);
create index intervention_notes_class on public.intervention_notes (class_id, written_at);
alter table public.intervention_notes enable row level security;
revoke all on public.intervention_notes from anon, authenticated;

/** A class's teacher records support given to one of the class's learners. */
create function public.add_intervention_note(p_class uuid, p_learner uuid, p_note text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_code text;
  v_id uuid;
begin
  select c.organisation_id into v_org from public.classes c where c.id = p_class;
  if v_org is null or not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher writes these' using errcode = '42501';
  end if;
  if not public.formal_active(v_org) then
    raise exception 'formal assessment is off for this school' using errcode = '42501';
  end if;
  if not exists (select 1 from public.class_learners cl
      where cl.class_id = p_class and cl.learner_id = p_learner) then
    raise exception 'that learner is not in this class' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_note, ''))) not between 3 and 500 then
    raise exception 'write the support given (3 to 500 characters)' using errcode = '22023';
  end if;
  select a.staff_code into v_code from public.adults a where a.user_id = public.current_adult();
  insert into public.intervention_notes (class_id, learner_id, note, written_by, staff_code)
    values (p_class, p_learner, btrim(p_note), public.current_adult(), v_code)
    returning id into v_id;
  return v_id;
end
$$;
revoke all on function public.add_intervention_note(uuid, uuid, text) from public, anon;
grant execute on function public.add_intervention_note(uuid, uuid, text) to authenticated;

/** Whoever wrote a note can take it back (a mistake); audited. */
create function public.delete_intervention_note(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  n public.intervention_notes;
begin
  select * into n from public.intervention_notes where id = p_id;
  if n.id is null or n.written_by is distinct from public.current_adult()
      or not public.is_class_staff(n.class_id) then
    raise exception 'only whoever wrote the note removes it' using errcode = '42501';
  end if;
  delete from public.intervention_notes where id = p_id;
  perform public.write_audit('assessment.intervention_delete', p_id::text, null,
    jsonb_build_object('class', n.class_id, 'written_at', n.written_at), null);
end
$$;
revoke all on function public.delete_intervention_note(uuid) from public, anon;
grant execute on function public.delete_intervention_note(uuid) to authenticated;

/** A class's notes, newest first, for its staff (nicknames on screen; the file uses Learner IDs). */
create function public.class_intervention_notes(p_class uuid)
returns table (id uuid, learner_id uuid, nickname text, learner_code text, note text,
  staff_code text, written_at timestamptz, mine boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher sees these' using errcode = '42501';
  end if;
  return query
    select n.id, l.id, l.nickname, l.learner_code, n.note, n.staff_code, n.written_at,
        n.written_by = public.current_adult()
      from public.intervention_notes n
      join public.learners l on l.id = n.learner_id
     where n.class_id = p_class
     order by n.written_at desc;
end
$$;
revoke all on function public.class_intervention_notes(uuid) from public, anon;
grant execute on function public.class_intervention_notes(uuid) to authenticated;

/** Everything in the class's teacher file, by Learner ID. */
create function public.teacher_file(p_class uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.classes;
  o public.organisations;
begin
  select * into c from public.classes where id = p_class;
  if c.id is null or not (public.is_class_staff(p_class) or public.is_smt(c.organisation_id)) then
    raise exception 'only the class''s teacher or the school''s SMT sees this' using errcode = '42501';
  end if;
  select * into o from public.organisations where id = c.organisation_id;
  if not public.formal_active(o.id) then
    raise exception 'formal assessment is off for this school' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'school', o.name,
    'emis', o.emis,
    'class', c.name,
    'made_at', now(),
    'learners', coalesce((select jsonb_agg(l.learner_code order by l.learner_code)
        from public.class_learners cl join public.learners l on l.id = cl.learner_id
       where cl.class_id = p_class), '[]'::jsonb),
    -- The assessment plans the class's tasks come from (the approved slots while a change waits).
    'programmes', coalesce((select jsonb_agg(jsonb_build_object(
          'year', p.year, 'grade', p.grade, 'phase', p.phase, 'scheme_id', p.scheme_id,
          'pack_version', p.pack_version, 'status', p.status,
          'slots', coalesce(p.approved_slots, p.slots),
          'approved_by', ap.staff_code, 'approved_at', p.approved_at,
          'published_at', p.published_at) order by p.year, p.grade)
        from public.programmes p
        left join public.adults ap on ap.user_id = p.approved_by
       where p.id in (select t.programme_id from public.task_allocations a
           join public.assessment_tasks t on t.id = a.task_id where a.class_id = p_class)),
      '[]'::jsonb),
    'tasks', coalesce((select jsonb_agg(x.task order by x.slot) from (
        select t.slot_id as slot, jsonb_build_object(
          'allocation_id', a.id, 'slot_id', t.slot_id, 'grade', p.grade, 'year', p.year,
          'title', v->>'title', 'version', (v->>'version')::int, 'topic', v->>'topic',
          'caps_codes', v->'caps_codes', 'marks', (v->>'marks')::int,
          'duration_minutes', (v->>'duration_minutes')::int, 'brief', v->>'brief',
          'memo', v->>'memo', 'rubric_id', v->>'rubric_id', 'lesson_id', v->>'lesson_id',
          'evidence', v->'evidence', 'resources', v->>'resources',
          'opens_at', a.opens_at, 'due_at', a.due_at,
          -- Pre-moderation: who approved this version of the task, and when.
          'approved_by', ap.staff_code, 'approved_at', tv.approved_at,
          'signed_by', so.staff_code, 'signed_at', so.signed_at,
          'results', coalesce((select jsonb_agg(jsonb_build_object(
                'learner_code', l.learner_code, 'status', tm.status,
                'percent', round(tm.percent, 1), 'staff_code', tm.staff_code,
                'marked_at', tm.marked_at, 'released', tm.released_at is not null)
                order by l.learner_code)
              from public.task_marks tm join public.learners l on l.id = tm.learner_id
             where tm.allocation_id = a.id), '[]'::jsonb),
          'moderations', coalesce((select jsonb_agg(jsonb_build_object(
                'layer', m.layer, 'outcome', m.outcome, 'report', m.report,
                'staff_code', m.staff_code,
                'signer', case when m.signer_name is not null
                  then m.signer_name || ', ' || m.signer_title end,
                'signed_at', m.signed_at, 'teacher_done_at', m.teacher_done_at,
                'sample', coalesce((select jsonb_agg(jsonb_build_object(
                      'learner_code', l.learner_code, 'percent', round(tm.percent, 1),
                      'moderated', round(mm.percent, 1), 'note', mm.note)
                      order by l.learner_code)
                    from unnest(m.sample) s
                    join public.learners l on l.id = s
                    left join public.task_marks tm on tm.allocation_id = a.id and tm.learner_id = s
                    left join public.moderation_marks mm
                      on mm.moderation_id = m.id and mm.learner_id = s), '[]'::jsonb))
                order by m.signed_at)
              from public.moderations m
             where m.allocation_id = a.id and m.signed_at is not null), '[]'::jsonb)) as task
          from public.task_allocations a
          join public.assessment_tasks t on t.id = a.task_id
          join public.programmes p on p.id = t.programme_id
          cross join lateral (select public.task_approved(t.id) as v) av
          left join public.assessment_task_versions tv
            on tv.task_id = t.id and tv.version = (av.v->>'version')::int
          left join public.adults ap on ap.user_id = tv.approved_by
          left join public.task_signoffs so on so.allocation_id = a.id
         where a.class_id = p_class) x), '[]'::jsonb),
    'interventions', coalesce((select jsonb_agg(jsonb_build_object(
          'learner_code', l.learner_code, 'note', n.note, 'staff_code', n.staff_code,
          'written_at', n.written_at) order by l.learner_code, n.written_at)
        from public.intervention_notes n join public.learners l on l.id = n.learner_id
       where n.class_id = p_class), '[]'::jsonb),
    -- The school's current opt-in record (FR-E1–E7).
    'opt_in', (select jsonb_build_object(
          'statement_version', f.statement_version, 'accepted_at', f.accepted_at,
          'accepted_by', ac.staff_code, 'confirmed_year', f.confirmed_year,
          'formal', f.formal, 'ai_moderation', f.ai_moderation, 'scans', f.scans,
          'admission_numbers', f.admission_numbers)
        from public.formal_enrolments f
        left join public.adults ac on ac.user_id = f.accepted_by
       where f.organisation_id = o.id)
  );
end
$$;
revoke all on function public.teacher_file(uuid) from public, anon;
grant execute on function public.teacher_file(uuid) to authenticated;

/**
 * The evidence appendix (FR-F3): each authenticated hand-in's items by Learner ID, for the class's
 * staff. Photos and programs are files the files service links to; it needs a connection.
 */
create function public.teacher_file_evidence(p_class uuid)
returns table (allocation_id uuid, learner_code text, type text, body text, sheet_code text,
  runs boolean, object_key text, description text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher sees this' using errcode = '42501';
  end if;
  return query
    select tm.allocation_id, l.learner_code, i.type::text, i.body, i.sheet_code, i.runs,
        i.object_key, i.description
      from public.task_marks tm
      join public.task_allocations a on a.id = tm.allocation_id
      join public.learners l on l.id = tm.learner_id
      join public.submission_items i on i.submission_id = tm.submission_id
     where a.class_id = p_class and i.hidden_at is null and not i.is_test
     order by tm.allocation_id, l.learner_code, i.position;
end
$$;
revoke all on function public.teacher_file_evidence(uuid) from public, anon;
grant execute on function public.teacher_file_evidence(uuid) to authenticated;
