-- AI first moderation of marking (assessment ASM-8b1; spec §6.1, §6.3; lawyer review §3.2). When
-- the class's teacher has marked a task, they ask for a first moderation of their marking. Rule
-- checks run at once in the database (free, §6.6): the same program or the same photo handed in by
-- more than one learner, a mark without the evidence the task asks for. Then the helper service
-- looks at each learner's work against the task, the memo and the teacher's marks and says
-- whether it agrees with the mark (or would give more or less), with a confidence and a short
-- note for adults. Authenticity signals are flags only, never findings. Everything lives in the
-- `ai_moderation` layer (mark_ai_reviews): the teacher's marks are never changed. The report and
-- the suggested sample are read here; the screens come in ASM-8b2. The DH moderates as before.
--   * Behind the `ai_moderation` legal switch and the school's opt-in B (migration 0227).
--   * A learner's work goes to the AI only with the parent's consent to AI checks (migration
--     0223; an adult learner's own). Without it the rule checks still run and a person looks.
--   * The helper gets the work under a random run id, valid 15 minutes, never with a name,
--     nickname, Learner ID or school; photos only after the face check passed or blurred them.

create type public.ai_mark_view as enum ('agree', 'higher', 'lower', 'unsure');

-- A teacher's request for a first moderation of one allocation's marking.
create table public.mark_ai_requests (
  allocation_id uuid primary key references public.task_allocations (id) on delete cascade,
  requested_by uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now()
);

-- One row per marked learner: the rule flags, and the AI's view once it has looked.
create table public.mark_ai_reviews (
  allocation_id uuid not null references public.mark_ai_requests (allocation_id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  mark_version int not null,
  flags text[] not null default '{}'
    check (flags <@ array['same_code', 'same_photo', 'no_evidence', 'mark_far']::text[]),
  -- Sent to the AI: the parent's consent and something on screen to look at.
  for_ai boolean not null,
  view public.ai_mark_view,
  ai_percent numeric(7, 4) check (ai_percent between 0 and 100),
  confidence numeric(3, 2) check (confidence between 0 and 1),
  note text check (length(note) <= 300),
  model text,
  prompt_version text check (prompt_version ~ '^[a-z]+-[0-9]+$'),
  reviewed_at timestamptz,
  primary key (allocation_id, learner_id),
  check ((view is null) = (reviewed_at is null))
);

create table public.mark_ai_runs (
  id uuid primary key default gen_random_uuid(),
  allocation_id uuid not null,
  learner_id uuid not null,
  mark_version int not null,
  taken_at timestamptz not null default now(),
  foreign key (allocation_id, learner_id)
    references public.mark_ai_reviews (allocation_id, learner_id) on delete cascade
);

alter table public.mark_ai_requests enable row level security;
alter table public.mark_ai_reviews enable row level security;
alter table public.mark_ai_runs enable row level security;
revoke all on public.mark_ai_requests, public.mark_ai_reviews, public.mark_ai_runs
  from public, anon, authenticated;

/** The newest hand-in of a learner for an allocation. */
create function public.allocation_hand_in(p_allocation uuid, p_learner uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select s.id from public.submissions s
   where s.allocation_id = p_allocation and p_learner = any (s.learner_ids)
   order by s.version desc limit 1
$$;
revoke all on function public.allocation_hand_in(uuid, uuid) from public, anon, authenticated;

/**
 * The class's teacher asks for a first moderation of their marking (again after changing marks:
 * the reviews start over). Every allocated learner must have a mark, excused or missing.
 */
create function public.request_ai_marking_review(p_allocation uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v_org uuid;
  v_task jsonb;
  v_evidence jsonb;
  n int;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher asks for this' using errcode = '42501';
  end if;
  v_org := public.allocation_org(a.id);
  if not public.ai_moderation_on(v_org) then
    raise exception 'AI moderation is not on for this school' using errcode = '22023';
  end if;
  if exists (select 1 from public.class_learners cl
              where cl.class_id = a.class_id and public.allocation_has(a, cl.learner_id)
                and not exists (select 1 from public.task_marks m
                                 where m.allocation_id = a.id and m.learner_id = cl.learner_id)) then
    raise exception 'mark every learner first' using errcode = '22023';
  end if;
  v_task := public.task_approved(a.task_id);
  v_evidence := v_task->'evidence';

  delete from public.mark_ai_requests where allocation_id = a.id;
  insert into public.mark_ai_requests (allocation_id, requested_by)
    values (a.id, public.current_adult());

  insert into public.mark_ai_reviews (allocation_id, learner_id, mark_version, flags, for_ai)
  select m.allocation_id, m.learner_id, m.version,
      array_remove(array[
        case when exists (
          select 1 from public.submission_items i
            join public.submissions s on s.id = i.submission_id
           where s.id = h.id and i.type = 'code' and i.hidden_at is null and i.sha256 is not null
             and exists (select 1 from public.submission_items j
                           join public.submissions t on t.id = j.submission_id
                          where t.allocation_id = a.id and t.id <> s.id and j.type = 'code'
                            and j.hidden_at is null and j.sha256 = i.sha256
                            and not (t.learner_ids && s.learner_ids)))
          then 'same_code' end,
        case when exists (
          select 1 from public.submission_items i
            join public.submissions s on s.id = i.submission_id
           where s.id = h.id and i.type = 'photo' and i.hidden_at is null and i.sha256 is not null
             and exists (select 1 from public.submission_items j
                          where j.type = 'photo' and j.sha256 = i.sha256
                            and j.submission_id <> s.id and j.hidden_at is null))
          then 'same_photo' end,
        case when m.status = 'marked' and (
            (coalesce(v_evidence->>'code', 'off') = 'required' and not exists (
              select 1 from public.submission_items i where i.submission_id = h.id
                 and i.type = 'code' and i.hidden_at is null))
            or (coalesce((v_evidence->'photos'->>'min')::int, 0) > 0 and not exists (
              select 1 from public.submission_items i where i.submission_id = h.id
                 and i.type = 'photo' and i.hidden_at is null))
            or (coalesce(v_evidence->>'notes', 'off') = 'required' and not exists (
              select 1 from public.submission_items i where i.submission_id = h.id
                 and i.type = 'notes' and i.hidden_at is null)))
          then 'no_evidence' end
      ], null),
      m.status = 'marked' and h.id is not null and public.has_ai_checks_consent(m.learner_id)
        and exists (select 1 from public.submission_items i
                     where i.submission_id = h.id and i.hidden_at is null and not i.is_test
                       and (i.type in ('code', 'notes')
                         or (i.type = 'photo' and public.ai_check_photo_ok(i.face_check))))
    from public.task_marks m
    left join lateral (select public.allocation_hand_in(a.id, m.learner_id) as id) h on true
   where m.allocation_id = a.id and m.status <> 'excused';
  get diagnostics n = row_count;
  perform public.write_audit('assessment.ai_marking_request', a.id::text, null,
    jsonb_build_object('learners', n), null);
  return n;
end
$$;

/** Marked work waiting for the AI's view, for the helper service: each under a new random run id. */
create function public.ai_marking_take(p_limit int default 5)
returns table (run_id uuid, grade int, title text, marks int, brief text, memo text,
  rubric_id text, scores jsonb, percent double precision, runs boolean, notes text[],
  code_key text, photo_keys text[])
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.mark_ai_reviews;
  a public.task_allocations;
  m public.task_marks;
  v_task jsonb;
  v_hand text;
  v_run uuid;
begin
  if not public.legal_switch_on('ai_moderation') then return; end if;
  for r in
    select x.* from public.mark_ai_reviews x
      join public.task_allocations al on al.id = x.allocation_id
      join public.task_marks tm on tm.allocation_id = x.allocation_id
                               and tm.learner_id = x.learner_id and tm.version = x.mark_version
     where x.for_ai and x.view is null
       and public.ai_moderation_on(public.allocation_org(al.id))
       and public.has_ai_checks_consent(x.learner_id)
       and not exists (select 1 from public.mark_ai_runs u
                        where u.allocation_id = x.allocation_id and u.learner_id = x.learner_id
                          and u.taken_at > now() - interval '15 minutes')
     order by x.allocation_id limit greatest(1, least(coalesce(p_limit, 5), 20))
       for update of x skip locked
  loop
    select * into a from public.task_allocations where id = r.allocation_id;
    select * into m from public.task_marks
     where allocation_id = r.allocation_id and learner_id = r.learner_id;
    v_task := public.task_approved(a.task_id);
    v_hand := public.allocation_hand_in(a.id, r.learner_id);
    insert into public.mark_ai_runs (allocation_id, learner_id, mark_version)
      values (r.allocation_id, r.learner_id, r.mark_version) returning id into v_run;
    return query select v_run,
      (select p.grade from public.programmes p
         join public.assessment_tasks t on t.programme_id = p.id where t.id = a.task_id),
      v_task->>'title', (v_task->>'marks')::int, v_task->>'brief', v_task->>'memo',
      v_task->>'rubric_id', m.scores, m.percent::double precision,
      (select bool_and(i.runs) from public.submission_items i
        where i.submission_id = v_hand and i.type = 'code' and i.hidden_at is null),
      array(select i.body from public.submission_items i
             where i.submission_id = v_hand and i.type = 'notes' and i.hidden_at is null
             order by i.position),
      (select i.object_key from public.submission_items i
        where i.submission_id = v_hand and i.type = 'code' and i.hidden_at is null
        order by i.position limit 1),
      array(select i.object_key from public.submission_items i
             where i.submission_id = v_hand and i.type = 'photo' and i.hidden_at is null
               and not i.is_test and public.ai_check_photo_ok(i.face_check)
             order by i.position limit 4);
  end loop;
end
$$;

/** The files of one run, for the files service (valid while the run is). */
create function public.ai_marking_run_keys(p_run uuid) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select i.object_key
    from public.mark_ai_runs u
    join public.submission_items i
      on i.submission_id = public.allocation_hand_in(u.allocation_id, u.learner_id)
   where u.id = p_run and u.taken_at > now() - interval '15 minutes'
     and i.object_key is not null and i.hidden_at is null and not i.is_test
     and (i.type = 'code' or (i.type = 'photo' and public.ai_check_photo_ok(i.face_check)))
     and public.legal_switch_on('ai_moderation')
$$;

/**
 * The helper records the AI's view of one learner's work. A stale run, a mark changed since, or
 * the switch off records nothing. A view 20 points or more from the teacher's adds `mark_far`.
 */
create function public.ai_marking_record(p_run uuid, p_view text, p_percent numeric,
  p_confidence numeric, p_note text, p_model text, p_prompt text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  u public.mark_ai_runs;
  v_mark numeric;
begin
  if not public.legal_switch_on('ai_moderation') then return false; end if;
  select * into u from public.mark_ai_runs
   where id = p_run and taken_at > now() - interval '15 minutes';
  if u.id is null then return false; end if;
  delete from public.mark_ai_runs where id = p_run;
  select percent into v_mark from public.task_marks
   where allocation_id = u.allocation_id and learner_id = u.learner_id
     and version = u.mark_version;
  if not found then return false; end if;
  update public.mark_ai_reviews
     set view = p_view::public.ai_mark_view,
         ai_percent = case when p_percent is null then null
                           else greatest(0, least(100, p_percent)) end,
         confidence = greatest(0, least(1, coalesce(p_confidence, 0))),
         note = nullif(left(btrim(coalesce(p_note, '')), 300), ''),
         model = p_model, prompt_version = p_prompt, reviewed_at = now(),
         flags = case when p_percent is not null and v_mark is not null
                        and abs(p_percent - v_mark) >= 20
                        and not 'mark_far' = any (flags)
                      then array_append(flags, 'mark_far') else flags end
   where allocation_id = u.allocation_id and learner_id = u.learner_id
     and mark_version = u.mark_version and view is null;
  return found;
end
$$;

/**
 * The first moderation of an allocation's marking, for the class's teacher and the SMT: each
 * learner's mark beside the rule flags and the AI's view, and the suggested sample for the DH
 * (§6.3): every flagged learner, every learner the AI was unsure of, and a stratified random
 * set of the rest (one in five from each third of the marks, at least one from each).
 */
create function public.marking_ai_report(p_allocation uuid)
returns table (learner_id uuid, status public.mark_status, percent double precision,
  flags text[], for_ai boolean, view public.ai_mark_view, ai_percent double precision,
  confidence double precision, note text, reviewed_at timestamptz, in_sample boolean,
  requested_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  q public.mark_ai_requests;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not (public.is_class_staff(a.class_id)
                          or public.is_smt(public.allocation_org(a.id))) then
    raise exception 'only the class''s teacher and the SMT see this' using errcode = '42501';
  end if;
  if not public.ai_moderation_on(public.allocation_org(a.id)) then return; end if;
  select * into q from public.mark_ai_requests where allocation_id = a.id;
  if q.allocation_id is null then return; end if;
  return query
    with rows as (
      select r.*, m.status as m_status, m.percent as m_percent,
          (cardinality(r.flags) > 0 or r.view = 'unsure'
            or (r.view is not null and r.confidence < 0.6)) as must
        from public.mark_ai_reviews r
        join public.task_marks m on m.allocation_id = r.allocation_id
                                and m.learner_id = r.learner_id
       where r.allocation_id = a.id
    ), banded as (
      select x.*, ntile(3) over (order by x.m_percent nulls first) as band,
          row_number() over (partition by x.must order by md5(x.learner_id::text || a.id::text))
            as rnd
        from rows x
    ), picked as (
      select b.*, row_number() over (partition by b.band order by b.rnd) as in_band,
          count(*) over (partition by b.band) as band_size
        from banded b where not b.must
    )
    select x.learner_id, x.m_status, x.m_percent::double precision, x.flags, x.for_ai, x.view,
        x.ai_percent::double precision, x.confidence::double precision, x.note, x.reviewed_at,
        x.must or exists (select 1 from picked p where p.learner_id = x.learner_id
                            and p.in_band <= greatest(1, ceil(p.band_size / 5.0))),
        q.requested_at
      from rows x
     order by x.m_percent nulls first, x.learner_id;
end
$$;

revoke all on function public.request_ai_marking_review(uuid) from public, anon;
grant execute on function public.request_ai_marking_review(uuid) to authenticated;
revoke all on function public.marking_ai_report(uuid) from public, anon;
grant execute on function public.marking_ai_report(uuid) to authenticated;
revoke all on function public.ai_marking_take(int), public.ai_marking_run_keys(uuid),
  public.ai_marking_record(uuid, text, numeric, numeric, text, text, text)
  from public, anon, authenticated;
grant execute on function public.ai_marking_take(int), public.ai_marking_run_keys(uuid),
  public.ai_marking_record(uuid, text, numeric, numeric, text, text, text) to service_role;
