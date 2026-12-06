-- Marks in the database (assessment spec §5.4, FR-M1–M4; ASM-5b). The class's teacher marks each
-- learner a task is given to: per question (a mark out of the task's total), per rubric
-- criterion (levels 1 to 4) or per checklist criterion (seen or not yet); or records a
-- non-submission, excused with a reason type (left out and re-weighted by the engine) or missing
-- (no valid reason: counts 0). Every save keeps the Staff ID and when it was marked, and the
-- earlier versions are kept. A mark counts only on authenticated evidence (FR-M2): while the
-- learner's latest hand-in isn't authenticated, it can't be marked. The markbook works offline,
-- so a save names the version it changes and a newer one on the server is not overwritten.
-- Marks reach the learner only when released, and only once every marked learner has feedback
-- (FR-M4). The percentage is worked out here the same way as packages/assess (calc.ts), so the
-- database never trusts a percentage from a phone. Changes after sign-off (FR-M5) come with the
-- sign-off itself (ASM-6).

create type public.mark_status as enum ('marked', 'excused', 'missing');

create table public.task_marks (
  allocation_id uuid not null references public.task_allocations (id) on delete restrict,
  learner_id uuid not null references public.learners (id) on delete cascade,
  status public.mark_status not null,
  /** {kind: marks, marks: [per question]} | {kind: rubric, levels: [1–4]} | {kind: checklist, seen: [..]} */
  scores jsonb,
  percent numeric(7, 4) check (percent between 0 and 100),
  reason public.reopen_reason,
  feedback text check (length(feedback) <= 1000),
  /** The authenticated hand-in it marks, if the task asks for one on screen. */
  submission_id text references public.submissions (id) on delete set null,
  version int not null default 1,
  marked_by uuid references auth.users (id) on delete set null,
  staff_code text not null,
  marked_at timestamptz not null,
  released_at timestamptz,
  primary key (allocation_id, learner_id),
  check ((status = 'marked') = (scores is not null and percent is not null)),
  check ((status = 'excused') = (reason is not null))
);

create table public.task_mark_history (
  allocation_id uuid not null,
  learner_id uuid not null,
  version int not null,
  status public.mark_status not null,
  scores jsonb,
  percent numeric(7, 4),
  reason public.reopen_reason,
  feedback text,
  submission_id text,
  staff_code text not null,
  marked_at timestamptz not null,
  replaced_at timestamptz not null default now(),
  primary key (allocation_id, learner_id, version),
  foreign key (allocation_id, learner_id)
    references public.task_marks (allocation_id, learner_id) on delete cascade
);

alter table public.task_marks enable row level security;
alter table public.task_mark_history enable row level security;
revoke all on public.task_marks, public.task_mark_history from public, anon, authenticated;

/**
 * A task's percentage from its scores, as packages/assess calc.ts taskPercent: marks out of the
 * task's total, the sum of rubric levels out of 4 per criterion, or checklist criteria seen out
 * of all. Raises on scores that don't fit the task. p_task is the approved task snapshot.
 */
create function public.score_percent(p_task jsonb, p_scores jsonb) returns numeric
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_kind text := p_scores->>'kind';
  v_criteria int;
  v_school public.school_rubrics;
  v_list jsonb;
  v_total numeric;
  v_sum numeric := 0;
  v_x jsonb;
begin
  if jsonb_typeof(p_scores) <> 'object' then raise exception 'marks: scores are missing'; end if;
  if p_task->>'school_rubric_id' is not null then
    select * into v_school from public.school_rubrics
     where id = (p_task->>'school_rubric_id')::uuid;
    if v_kind <> v_school.kind then raise exception 'marks: this task uses a %', v_school.kind; end if;
    v_criteria := jsonb_array_length(v_school.criteria);
  elsif p_task->>'rubric_id' is not null then
    if v_kind not in ('rubric', 'checklist') then
      raise exception 'marks: this task uses a rubric or checklist';
    end if;
  elsif v_kind <> 'marks' then
    raise exception 'marks: this task is marked out of %', p_task->>'marks';
  end if;

  if v_kind = 'marks' then
    v_list := p_scores->'marks';
    v_total := (p_task->>'marks')::numeric;
    if jsonb_typeof(v_list) <> 'array' or jsonb_array_length(v_list) not between 1 and 50 then
      raise exception 'marks: 1 to 50 questions';
    end if;
    for v_x in select * from jsonb_array_elements(v_list) loop
      if jsonb_typeof(v_x) <> 'number' or (v_x #>> '{}')::numeric < 0 then
        raise exception 'marks: each question has a mark of 0 or more';
      end if;
      v_sum := v_sum + (v_x #>> '{}')::numeric;
    end loop;
    if v_total is null or v_total <= 0 or v_sum > v_total then
      raise exception 'marks: the marks add up to more than the task''s %', v_total;
    end if;
    return 100 * v_sum / v_total;
  elsif v_kind = 'rubric' then
    v_list := p_scores->'levels';
    if jsonb_typeof(v_list) <> 'array' or jsonb_array_length(v_list) not between 2 and 8
       or (v_criteria is not null and jsonb_array_length(v_list) <> v_criteria) then
      raise exception 'marks: a level for every criterion';
    end if;
    for v_x in select * from jsonb_array_elements(v_list) loop
      if jsonb_typeof(v_x) <> 'number' or (v_x #>> '{}') !~ '^[1-4]$' then
        raise exception 'marks: a rubric level is 1 to 4';
      end if;
      v_sum := v_sum + (v_x #>> '{}')::int;
    end loop;
    return 100 * v_sum / (4 * jsonb_array_length(v_list));
  elsif v_kind = 'checklist' then
    v_list := p_scores->'seen';
    if jsonb_typeof(v_list) <> 'array' or jsonb_array_length(v_list) not between 2 and 8
       or (v_criteria is not null and jsonb_array_length(v_list) <> v_criteria) then
      raise exception 'marks: seen or not yet for every criterion';
    end if;
    for v_x in select * from jsonb_array_elements(v_list) loop
      if jsonb_typeof(v_x) <> 'boolean' then raise exception 'marks: seen or not yet'; end if;
      if (v_x #>> '{}')::boolean then v_sum := v_sum + 1; end if;
    end loop;
    return 100 * v_sum / jsonb_array_length(v_list);
  end if;
  raise exception 'marks: unknown kind of score';
end;
$$;
revoke all on function public.score_percent(jsonb, jsonb) from public, anon, authenticated;

/**
 * The class's teacher saves a learner's mark or non-submission. p_base is the version the phone
 * changed (0 for a first mark); a newer one on the server is not overwritten. Returns the new
 * version and the percentage worked out here.
 */
create function public.save_mark(p_allocation uuid, p_learner uuid, p_base int,
  p_status public.mark_status, p_scores jsonb, p_reason public.reopen_reason, p_feedback text,
  p_marked_at timestamptz)
returns table (version int, percent double precision)
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v_task jsonb;
  v_old public.task_marks;
  v_sub public.submissions;
  v_percent numeric;
  v_staff text := public.my_staff_code();
  v_feedback text := nullif(btrim(coalesce(p_feedback, '')), '');
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher marks its work' using errcode = '42501';
  end if;
  if v_staff is null then raise exception 'A Staff ID is needed to mark' using errcode = '42501'; end if;
  if not public.allocation_has(a, p_learner) then
    raise exception 'the task is not given to this learner' using errcode = '22023';
  end if;
  if p_marked_at is null or p_marked_at > now() + interval '5 minutes' then
    raise exception 'The phone''s clock is ahead' using errcode = '22023';
  end if;
  select * into v_old from public.task_marks m
   where m.allocation_id = a.id and m.learner_id = p_learner for update;
  if coalesce(v_old.version, 0) <> coalesce(p_base, 0) then
    raise exception 'changed: someone saved a newer mark for this learner'
      using errcode = '40001';
  end if;

  -- The learner's latest hand-in: it must be authenticated before it is marked (FR-M2).
  select * into v_sub from public.submissions s
   where s.allocation_id = a.id and p_learner = any (s.learner_ids)
   order by s.version desc, s.handed_in_at desc limit 1;
  v_task := public.task_approved(a.task_id);
  if p_status = 'marked' then
    if v_sub.id is not null and v_sub.locked_at is null then
      raise exception 'authenticate the hand-in before marking it' using errcode = '22023';
    end if;
    v_percent := round(public.score_percent(v_task, p_scores), 4);
  elsif p_scores is not null then
    raise exception 'marks: only a marked task has scores' using errcode = '22023';
  end if;
  if p_status = 'excused' and p_reason is null then
    raise exception 'an excused task needs a reason type' using errcode = '22023';
  end if;
  if p_status <> 'excused' and p_reason is not null then
    raise exception 'only an excused task has a reason' using errcode = '22023';
  end if;
  if length(v_feedback) > 1000 then raise exception 'feedback is at most 1000 characters'; end if;

  if v_old.version is not null then
    insert into public.task_mark_history (allocation_id, learner_id, version, status, scores,
        percent, reason, feedback, submission_id, staff_code, marked_at)
      values (v_old.allocation_id, v_old.learner_id, v_old.version, v_old.status, v_old.scores,
        v_old.percent, v_old.reason, v_old.feedback, v_old.submission_id, v_old.staff_code,
        v_old.marked_at);
  end if;
  insert into public.task_marks (allocation_id, learner_id, status, scores, percent, reason,
      feedback, submission_id, version, marked_by, staff_code, marked_at, released_at)
    values (a.id, p_learner, p_status, case when p_status = 'marked' then p_scores end,
      v_percent, p_reason, v_feedback,
      case when p_status = 'marked' and v_sub.locked_at is not null then v_sub.id end,
      coalesce(v_old.version, 0) + 1, public.current_adult(), v_staff, p_marked_at,
      v_old.released_at)
    on conflict (allocation_id, learner_id) do update
      set status = excluded.status, scores = excluded.scores, percent = excluded.percent,
          reason = excluded.reason, feedback = excluded.feedback,
          submission_id = excluded.submission_id, version = excluded.version,
          marked_by = excluded.marked_by, staff_code = excluded.staff_code,
          marked_at = excluded.marked_at;
  -- The audit log keeps who marked and which version, never the mark or the reason.
  perform public.write_audit('mark.save', a.id::text, null,
    jsonb_build_object('version', coalesce(v_old.version, 0) + 1, 'staff', v_staff,
      'released', v_old.released_at is not null), null);
  return query select coalesce(v_old.version, 0) + 1, v_percent::double precision;
end;
$$;
revoke all on function public.save_mark(uuid, uuid, int, public.mark_status, jsonb,
  public.reopen_reason, text, timestamptz) from public, anon;
grant execute on function public.save_mark(uuid, uuid, int, public.mark_status, jsonb,
  public.reopen_reason, text, timestamptz) to authenticated;

/**
 * The class's teacher releases a task's marks to the learners (FR-M4): only when every marked
 * learner has feedback. Returns how many were released.
 */
create function public.release_marks(p_allocation uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v_n int;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher releases its marks' using errcode = '42501';
  end if;
  select count(*) into v_n from public.task_marks m
   where m.allocation_id = a.id and m.status = 'marked' and m.feedback is null;
  if v_n > 0 then
    raise exception 'feedback: % marked learner(s) have no feedback yet', v_n
      using errcode = '22023';
  end if;
  update public.task_marks m set released_at = now()
   where m.allocation_id = a.id and m.released_at is null;
  get diagnostics v_n = row_count;
  perform public.write_audit('mark.release', a.id::text, null,
    jsonb_build_object('count', v_n, 'staff', public.my_staff_code()), null);
  return v_n;
end;
$$;
revoke all on function public.release_marks(uuid) from public, anon;
grant execute on function public.release_marks(uuid) to authenticated;

/** For the class's staff: every learner a task is given to, with their mark (nicknames only). */
create function public.task_marks_for(p_allocation uuid)
returns table (learner_id uuid, nickname text, status public.mark_status, scores jsonb,
  percent double precision, reason public.reopen_reason, feedback text, submission_id text,
  version int, staff_code text, marked_at timestamptz, released_at timestamptz,
  hand_in_id text, hand_in_locked boolean)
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
    select l.id, l.nickname, m.status, m.scores, m.percent::double precision, m.reason, m.feedback,
        m.submission_id, m.version, m.staff_code, m.marked_at, m.released_at,
        s.id, s.locked_at is not null
      from public.class_learners cl
      join public.learners l on l.id = cl.learner_id
      left join public.task_marks m on m.allocation_id = a.id and m.learner_id = l.id
      left join lateral (select * from public.submissions x
          where x.allocation_id = a.id and l.id = any (x.learner_ids)
          order by x.version desc limit 1) s on true
     where cl.class_id = a.class_id and public.allocation_has(a, l.id)
     order by l.nickname;
end;
$$;
revoke all on function public.task_marks_for(uuid) from public, anon;
grant execute on function public.task_marks_for(uuid) to authenticated;

/** For a signed-in learner: their released marks, with the feedback (never the Staff ID). */
create function public.my_marks()
returns table (allocation_id uuid, title text, status public.mark_status,
  percent double precision,
  feedback text, released_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select m.allocation_id, public.task_approved(a.task_id)->>'title', m.status,
      m.percent::double precision,
      m.feedback, m.released_at
    from public.task_marks m
    join public.task_allocations a on a.id = m.allocation_id
   where m.learner_id = public.current_learner() and m.released_at is not null
   order by m.released_at desc
$$;
revoke all on function public.my_marks() from public, anon;
grant execute on function public.my_marks() to authenticated;
