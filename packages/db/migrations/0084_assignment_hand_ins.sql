-- Submissions S3, part a (docs/specs/submissions.md §5, FR-S9; assessment spec FR-M2, FR-M3,
-- FR-T7): handing in a formal task. A learner hands in against an open allocation (ASM-4b2) and
-- the evidence it asks of them (the task's, or the teacher's other evidence for that learner):
-- notes and an answer-sheet code only where asked, a required item must be there, photos from
-- the camera only, and no more files than asked for. On time or late is decided by the server
-- clock against the due date. Handing in again is allowed until the due date; after it, only a
-- second opportunity the teacher opens for that learner (FR-M3, with a reason type and a new due
-- date) lets them. The teacher authenticates a hand-in (FR-M2): it locks, and the hash of every
-- item is stored and can be checked later.

alter type public.submission_context add value if not exists 'assignment';

alter table public.submissions
  add column allocation_id uuid references public.task_allocations (id) on delete restrict;
alter table public.submissions drop constraint submissions_context_ref_check;
alter table public.submissions add constraint submissions_context_ref_check check (
  case when allocation_id is null then context_ref ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$'
       else context_ref = allocation_id::text end);
create index submissions_allocation on public.submissions (allocation_id)
  where allocation_id is not null;

-- A second opportunity (FR-M3): only the kind of reason is kept, never the details.
create type public.reopen_reason as enum ('illness', 'family', 'school', 'technical', 'other');

create table public.task_reopenings (
  allocation_id uuid not null references public.task_allocations (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  reason public.reopen_reason not null,
  due_at timestamptz not null,
  reopened_by uuid references auth.users (id) on delete set null,
  reopened_at timestamptz not null default now(),
  primary key (allocation_id, learner_id)
);
alter table public.task_reopenings enable row level security;
revoke all on public.task_reopenings from public, anon, authenticated;

/** What this learner is asked to hand in for an allocation: their own evidence or the task's. */
create function public.allocation_evidence(a public.task_allocations, p_learner uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select o.evidence from public.task_learner_options o
      where o.allocation_id = a.id and o.learner_id = p_learner),
    public.task_approved(a.task_id)->'evidence')
$$;
revoke all on function public.allocation_evidence(public.task_allocations, uuid)
  from public, anon, authenticated;

/** The learner's due date: a second opportunity's, or the allocation's. */
create function public.allocation_due(a public.task_allocations, p_learner uuid)
returns timestamptz
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select r.due_at from public.task_reopenings r
    where r.allocation_id = a.id and r.learner_id = p_learner), a.due_at)
$$;
revoke all on function public.allocation_due(public.task_allocations, uuid)
  from public, anon, authenticated;

/**
 * The evidence hash (FR-M2): SHA-256 over every item in order, files by their stored SHA-256,
 * notes and answer-sheet codes by their words.
 */
create function public.submission_hash(p_submission text) returns text
language sql stable security definer
set search_path = ''
as $$
  select encode(sha256(convert_to(coalesce(string_agg(
      i.position || '|' || i.type || '|' || coalesce(i.sha256,
        encode(sha256(convert_to(coalesce(i.prompt, '') || '|' || coalesce(i.body, '') || '|'
          || coalesce(i.sheet_code, ''), 'UTF8')), 'hex')),
      E'\n' order by i.position, i.id), ''), 'UTF8')), 'hex')
    from public.submission_items i
   where i.submission_id = p_submission
$$;
revoke all on function public.submission_hash(text) from public, anon, authenticated;

/**
 * A signed-in learner hands in a formal task (submissions §4.1). The id is made on the phone,
 * so sending it twice is harmless. Returns the version and whether it is late.
 */
create function public.hand_in_task(p_id text, p_allocation uuid, p_recorded_at timestamptz,
  p_items jsonb, p_files int)
returns table (version int, late boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  a public.task_allocations;
  e jsonb;
  v_due timestamptz;
  v_prev int;
  v_version int;
  v_late boolean;
  v_item jsonb;
  v_pos int := 0;
  v_notes int := 0;
  v_max_files int;
  v_min_files int;
  v_reopened timestamptz;
begin
  if v_learner is null then raise exception 'Sign in as a learner to hand in work'; end if;
  if not public.has_consent(v_learner, 'record') then
    raise exception 'A parent has not agreed to keep this learner''s work';
  end if;
  return query select s.version, s.late from public.submissions s where s.id = p_id;
  if found then return; end if;

  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.allocation_has(a, v_learner) or not public.allocation_open(a) then
    raise exception 'This task isn''t open for you';
  end if;
  e := public.allocation_evidence(a, v_learner);
  v_due := public.allocation_due(a, v_learner);
  select r.reopened_at into v_reopened from public.task_reopenings r
   where r.allocation_id = a.id and r.learner_id = v_learner;
  select count(*) into v_prev from public.submissions s
   where s.allocation_id = a.id and v_learner = any (s.learner_ids);
  -- After the due date, only a first hand-in (marked late) or a second opportunity.
  if v_prev > 0 and now() > v_due then
    raise exception 'The due date has passed: ask your teacher';
  end if;
  -- Authenticated work stays as it is, unless a second opportunity came after it.
  if exists (select 1 from public.submissions s
      where s.allocation_id = a.id and v_learner = any (s.learner_ids)
        and s.locked_at is not null and (v_reopened is null or s.locked_at > v_reopened)) then
    raise exception 'Your teacher has checked this work: ask them to reopen it';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 8 then
    raise exception 'Too many items';
  end if;
  v_max_files := (case when e->>'code' = 'off' then 0 else 1 end)
    + coalesce((e->'photos'->>'max')::int, 0);
  v_min_files := (case when e->>'code' = 'required' then 1 else 0 end)
    + coalesce((e->'photos'->>'min')::int, 0);
  if p_files is null or p_files < v_min_files or p_files > v_max_files then
    raise exception 'evidence: the files don''t match what the task asks for';
  end if;
  if jsonb_array_length(p_items) + p_files = 0 then raise exception 'Nothing to hand in'; end if;
  if p_recorded_at > now() + interval '5 minutes' then
    raise exception 'The phone''s clock is ahead';
  end if;

  v_version := v_prev + 1;
  v_late := now() > v_due;
  insert into public.submissions (id, context, context_ref, allocation_id, learner_ids,
      submitted_by_learner, version, files_expected, recorded_at, due_at, late)
    values (p_id, 'assignment', a.id::text, a.id, array[v_learner], v_learner, v_version,
      p_files, p_recorded_at, v_due, v_late);
  for v_item in select * from jsonb_array_elements(p_items) loop
    if v_item->>'type' = 'notes' and e->>'notes' <> 'off' then
      insert into public.submission_items (submission_id, type, position, prompt, body)
        values (p_id, 'notes', v_pos, v_item->>'prompt', v_item->>'body');
      v_notes := v_notes + 1;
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
  if e->>'notes' = 'required' and v_notes = 0 then
    raise exception 'evidence: the task asks for written notes';
  end if;
  return query select v_version, v_late;
end;
$$;
revoke all on function public.hand_in_task(text, uuid, timestamptz, jsonb, int) from public, anon;
grant execute on function public.hand_in_task(text, uuid, timestamptz, jsonb, int)
  to authenticated;

/**
 * Files for a hand-in (as 0077), plus the rules for a formal task: only the kinds of file it
 * asks for, one program, no more photos than asked, and photos from the camera only.
 */
create or replace function public.begin_upload(p_submission text, p_type public.submission_item_type,
  p_position int, p_content_type text, p_bytes int, p_sha256 text, p_meta jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_quota uuid;
  v_used bigint;
  v_limit bigint;
  v_ticket uuid;
  v_sub public.submissions;
  a public.task_allocations;
  e jsonb;
begin
  if v_learner is not null then
    if not exists (select 1 from public.submissions s where s.id = p_submission
        and s.submitted_by_learner = v_learner and s.locked_at is null) then
      raise exception 'Not your submission';
    end if;
    v_quota := v_learner;
  elsif v_adult is not null then
    select s.learner_ids[1] into v_quota from public.submissions s
     where s.id = p_submission and s.submitted_by_adult = v_adult and s.locked_at is null;
    if v_quota is null then raise exception 'Not your submission'; end if;
  else
    raise exception 'Sign in as a learner to hand in work';
  end if;
  if p_type not in ('code', 'photo', 'file') then raise exception 'Not a file'; end if;
  if p_position < 8 or p_position > 20 then raise exception 'Files go after the text items'; end if;
  if (p_type = 'photo') <> (p_content_type in ('image/webp', 'image/jpeg'))
     or (p_type <> 'photo' and p_content_type <> 'application/json') then
    raise exception 'Wrong kind of file';
  end if;
  if p_type = 'photo' and (p_meta->>'face_check' is null or p_meta->>'description' is null) then
    raise exception 'A photo needs its face check and a description';
  end if;
  if p_type = 'photo' and p_meta->>'face_check' not in ('passed', 'blurred', 'off') then
    raise exception 'A photo needs its face check and a description';
  end if;
  if p_type = 'photo' and p_meta->>'face_check' = 'off' and public.face_blur_on() then
    raise exception 'face check: faces must be blurred; add the photo again';
  end if;
  select * into v_sub from public.submissions where id = p_submission;
  if v_sub.allocation_id is not null then
    select * into a from public.task_allocations where id = v_sub.allocation_id;
    e := public.allocation_evidence(a, v_sub.learner_ids[1]);
    if p_type = 'file' or (p_type = 'code' and e->>'code' = 'off') then
      raise exception 'evidence: the task doesn''t ask for this';
    end if;
    if p_type = 'code' and exists (select 1 from public.submission_items i
        where i.submission_id = p_submission and i.type = 'code') then
      raise exception 'evidence: one program only';
    end if;
    if p_type = 'photo' and (select count(*) from public.submission_items i
        where i.submission_id = p_submission and i.type = 'photo')
        >= coalesce((e->'photos'->>'max')::int, 0) then
      raise exception 'evidence: no more photos';
    end if;
    -- Camera only for formal work (submissions S3): Collect is the teacher's own camera.
    if p_type = 'photo' and coalesce(p_meta->>'source', '') not in ('camera', 'collect') then
      raise exception 'evidence: take the photo with the camera';
    end if;
  end if;
  if (select count(*) from public.submission_items i where i.submission_id = p_submission
      and i.object_key is not null)
     >= (select files_expected from public.submissions where id = p_submission) then
    raise exception 'All this submission''s files are in';
  end if;
  insert into public.learner_quota (learner_id) values (v_quota) on conflict do nothing;
  select used_bytes, limit_bytes into v_used, v_limit from public.learner_quota
    where learner_id = v_quota;
  -- Formal work goes through a full quota (FR-S12); the back office sees it in the stats.
  if v_used + p_bytes > v_limit and v_sub.allocation_id is null then
    raise exception 'quota: storage is full';
  end if;
  insert into public.upload_tickets (submission_id, learner_id, type, position, content_type,
      bytes, sha256, meta)
    values (p_submission, v_quota, p_type, p_position, p_content_type, p_bytes, p_sha256,
      coalesce(p_meta, '{}'))
    returning id into v_ticket;
  return v_ticket;
end;
$$;

/**
 * The class's teacher authenticates a learner's hand-in (FR-M2): every file is in, it locks,
 * and its hash is kept. Locked work can't change; a second opportunity starts a new version.
 */
create function public.lock_hand_in(p_submission text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.submissions;
  v_class uuid;
  v_hash text;
begin
  select * into s from public.submissions where id = p_submission for update;
  select a.class_id into v_class from public.task_allocations a where a.id = s.allocation_id;
  if s.id is null or v_class is null or not public.is_class_staff(v_class) then
    raise exception 'only the class''s teacher authenticates its work' using errcode = '42501';
  end if;
  if s.locked_at is not null then return s.evidence_hash; end if;
  if (select count(*) from public.submission_items i
       where i.submission_id = s.id and i.object_key is not null) < s.files_expected then
    raise exception 'not every file has arrived yet' using errcode = '22023';
  end if;
  v_hash := public.submission_hash(s.id);
  update public.submissions set locked_at = now(), evidence_hash = v_hash where id = s.id;
  perform public.write_audit('submission.lock', s.id, null,
    jsonb_build_object('allocation', s.allocation_id, 'version', s.version, 'hash', v_hash),
    null);
  return v_hash;
end;
$$;
revoke all on function public.lock_hand_in(text) from public, anon;
grant execute on function public.lock_hand_in(text) to authenticated;

/** Does a locked hand-in still match its hash? For the class's staff (and moderators later). */
create function public.hand_in_intact(p_submission text) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  s public.submissions;
  v_class uuid;
begin
  select * into s from public.submissions where id = p_submission;
  select a.class_id into v_class from public.task_allocations a where a.id = s.allocation_id;
  if s.id is null or v_class is null or not public.is_class_staff(v_class) then
    raise exception 'only the class''s teacher checks its work' using errcode = '42501';
  end if;
  return s.locked_at is not null and s.evidence_hash = public.submission_hash(s.id);
end;
$$;
revoke all on function public.hand_in_intact(text) from public, anon;
grant execute on function public.hand_in_intact(text) to authenticated;

/** A second opportunity for one learner (FR-M3): a reason type and a new due date. */
create function public.reopen_task(p_allocation uuid, p_learner uuid,
  p_reason public.reopen_reason, p_due timestamptz) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher reopens its tasks' using errcode = '42501';
  end if;
  if not public.allocation_has(a, p_learner) then
    raise exception 'the task is not allocated to this learner' using errcode = '22023';
  end if;
  if p_due is null or p_due <= now() or p_due > now() + interval '1 year' then
    raise exception 'the new due date is in the future, within a year' using errcode = '22023';
  end if;
  insert into public.task_reopenings (allocation_id, learner_id, reason, due_at, reopened_by)
    values (p_allocation, p_learner, p_reason, p_due, public.current_adult())
    on conflict (allocation_id, learner_id) do update
      set reason = excluded.reason, due_at = excluded.due_at,
          reopened_by = excluded.reopened_by, reopened_at = now();
  -- The audit log keeps that a learner's task was reopened, not why.
  perform public.write_audit('submission.reopen', p_allocation::text, null,
    jsonb_build_object('due', p_due), null);
end;
$$;
revoke all on function public.reopen_task(uuid, uuid, public.reopen_reason, timestamptz)
  from public, anon;
grant execute on function public.reopen_task(uuid, uuid, public.reopen_reason, timestamptz)
  to authenticated;

/**
 * For the class's teacher: every learner an allocation is for, with their latest hand-in (on
 * time or late, files in, locked) and any second opportunity.
 */
create function public.task_hand_ins(p_allocation uuid)
returns table (learner_id uuid, nickname text, submission_id text, version int,
  handed_in_at timestamptz, late boolean, files_in int, files_expected int,
  locked_at timestamptz, due_at timestamptz, reopened boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher sees this' using errcode = '42501';
  end if;
  return query
    select l.id, l.nickname, s.id, s.version, s.handed_in_at, s.late,
        (select count(*)::int from public.submission_items i
          where i.submission_id = s.id and i.object_key is not null),
        s.files_expected, s.locked_at, public.allocation_due(a, l.id),
        exists (select 1 from public.task_reopenings r
          where r.allocation_id = a.id and r.learner_id = l.id)
      from public.class_learners cl
      join public.learners l on l.id = cl.learner_id
      left join lateral (select * from public.submissions x
          where x.allocation_id = a.id and l.id = any (x.learner_ids)
          order by x.version desc limit 1) s on true
     where cl.class_id = a.class_id and public.allocation_has(a, l.id)
     order by l.nickname;
end;
$$;
revoke all on function public.task_hand_ins(uuid) from public, anon;
grant execute on function public.task_hand_ins(uuid) to authenticated;

/** The learner's open tasks (as 0082) with their own due date and latest hand-in. */
drop function public.my_formal_tasks();
create function public.my_formal_tasks()
returns table (allocation_id uuid, school text, title text, topic text, marks int,
  duration_minutes int, brief text, rubric_id text, evidence jsonb, language text,
  opens_at timestamptz, due_at timestamptz, mode public.allocation_mode, partners text[],
  handed_in_version int, handed_in_at timestamptz, late boolean, locked boolean,
  reopened boolean)
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select a.*, public.task_approved(a.task_id) as v,
        public.allocation_evidence(a, public.current_learner()) as ev,
        public.allocation_due(a, public.current_learner()) as due
      from public.task_allocations a
      join public.class_learners cl
        on cl.class_id = a.class_id and cl.learner_id = public.current_learner()
     where public.allocation_has(a, public.current_learner())
       and public.allocation_open(a)
       and public.allocation_due(a, public.current_learner()) > now() - interval '30 days')
  select m.id, o.name, m.v->>'title', m.v->>'topic', (m.v->>'marks')::int,
      (m.v->>'duration_minutes')::int, m.v->>'brief', m.v->>'rubric_id',
      m.ev, m.v->>'language', m.opens_at, m.due, m.mode,
      case when m.mode = 'individual' then '{}'::text[] else array(
        select l.nickname from jsonb_array_elements(m.groups) g
          cross join jsonb_array_elements_text(g) x
          join public.learners l on l.id = x::uuid
         where g ? public.current_learner()::text and x <> public.current_learner()::text
         order by l.nickname) end,
      s.version, s.handed_in_at, s.late, s.locked_at is not null,
      exists (select 1 from public.task_reopenings r
        where r.allocation_id = m.id and r.learner_id = public.current_learner())
    from mine m
    join public.classes c on c.id = m.class_id
    join public.organisations o on o.id = c.organisation_id
    left join lateral (select * from public.submissions x
        where x.allocation_id = m.id and public.current_learner() = any (x.learner_ids)
        order by x.version desc limit 1) s on true
   where m.v is not null
   order by 12
$$;
revoke all on function public.my_formal_tasks() from public, anon;
grant execute on function public.my_formal_tasks() to authenticated;
