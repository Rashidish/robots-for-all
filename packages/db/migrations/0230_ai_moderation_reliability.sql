-- AI first moderation: reliability and cost (assessment ASM-8c1; spec §6.5, §6.6, H-5).
--   * Calibration gate: the AI moderates a kind of work (tasks, or marking) of a task type, and for
--     marking each kind of evidence (digital, photo, scan), only once a calibration run of that
--     prompt version matched people's moderation on at least 90% of a set already moderated by
--     people. The owner records each run in the back office; until then nothing of that kind is
--     handed to the helper.
--   * Agreement tracking: the DH says whether they agree with each finding (tasks, migration 0227)
--     or with the AI's view of each learner's mark (marking, here). When agreement over the last
--     answers falls below the floor the owner set, that task type falls back to advisory only
--     (blocking findings shown as advisory, with a note) or off (nothing new handed out).
--   * Caps per school, per day and per term (calendar quarter, as term_of), after which the AI
--     step waits and moderation carries on with people only (H-5).
-- The floor, the window, the fallback and the caps are the owner's to set; while a value is empty
-- there is no fallback and no cap. Still behind the `ai_moderation` legal switch and opt-in B.

create type public.ai_check_kind as enum ('task', 'marking');
create type public.ai_evidence_kind as enum ('digital', 'photo', 'scan');

create table public.ai_calibrations (
  id uuid primary key default gen_random_uuid(),
  kind public.ai_check_kind not null,
  task_type text not null check (task_type ~ '^[a-z_]{1,40}$'),
  evidence public.ai_evidence_kind,
  prompt_version text not null check (prompt_version ~ '^[a-z]+-[0-9]+$'),
  items int not null check (items between 1 and 10000),
  matched int not null check (matched between 0 and items),
  note text check (note is null or length(note) <= 500),
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now(),
  check ((kind = 'task') = (evidence is null))
);
create index ai_calibrations_key on public.ai_calibrations (kind, task_type, prompt_version);

create table public.ai_moderation_settings (
  id int primary key default 1 check (id = 1),
  agreement_floor numeric check (agreement_floor is null or agreement_floor between 0 and 1),
  agreement_window int not null default 50 check (agreement_window between 10 and 1000),
  agreement_min int not null default 20 check (agreement_min between 1 and 1000),
  fallback text not null default 'advisory' check (fallback in ('advisory', 'off')),
  school_daily_cap int check (school_daily_cap is null or school_daily_cap > 0),
  school_term_cap int check (school_term_cap is null or school_term_cap > 0),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.ai_moderation_settings (id) values (1);

alter table public.mark_ai_reviews
  add column agreed boolean,
  add column agreed_by uuid references auth.users (id) on delete set null,
  add column agreed_at timestamptz;

alter table public.ai_calibrations enable row level security;
alter table public.ai_moderation_settings enable row level security;
revoke all on public.ai_calibrations, public.ai_moderation_settings
  from public, anon, authenticated;

/** A task's type from its programme's slot (test, practical, project, ...). */
create function public.task_slot_type(p_task uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select s->>'type'
    from public.assessment_tasks t
    join public.programmes p on p.id = t.programme_id,
    jsonb_array_elements(coalesce(p.approved_slots, p.slots)) s
   where t.id = p_task and s->>'id' = t.slot_id
   limit 1
$$;

/** The evidence the AI would see for a learner's hand-in: photos, or digital work only. */
create function public.mark_evidence_kind(p_allocation uuid, p_learner uuid)
returns public.ai_evidence_kind
language sql stable security definer
set search_path = ''
as $$
  select case when exists (
    select 1 from public.submission_items i
     where i.submission_id = public.allocation_hand_in(p_allocation, p_learner)
       and i.type = 'photo' and i.hidden_at is null and not i.is_test
       and public.ai_check_photo_ok(i.face_check))
    then 'photo'::public.ai_evidence_kind else 'digital'::public.ai_evidence_kind end
$$;

/** The calibration gate: the latest run for this kind, type, evidence and prompt matched 90%. */
create function public.ai_calibration_ok(p_kind public.ai_check_kind, p_type text,
  p_evidence public.ai_evidence_kind, p_prompt text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select c.matched * 10 >= c.items * 9
      from public.ai_calibrations c
     where c.kind = p_kind and c.task_type = p_type and c.prompt_version = p_prompt
       and c.evidence is not distinct from p_evidence
     order by c.recorded_at desc limit 1), false)
$$;

/** The DH's answers over the last window for a kind and task type: how many, how many agreed. */
create function public.ai_agreement(p_kind public.ai_check_kind, p_type text)
returns table (answered int, agreed int)
language sql stable security definer
set search_path = ''
as $$
  with s as (select agreement_window as w from public.ai_moderation_settings where id = 1),
  answers as (
    select f.agreed, f.agreed_at from public.task_ai_findings f
     where p_kind = 'task' and f.agreed is not null
       and public.task_slot_type(f.task_id) = p_type
    union all
    select x.agreed, x.agreed_at from public.mark_ai_reviews x
      join public.task_allocations a on a.id = x.allocation_id
     where p_kind = 'marking' and x.agreed is not null
       and public.task_slot_type(a.task_id) = p_type
  ), last as (select * from answers order by agreed_at desc limit (select w from s))
  select count(*)::int, (count(*) filter (where last.agreed))::int from last
$$;

/** 'live', or the owner's fallback ('advisory' or 'off') once agreement fell below the floor. */
create function public.ai_check_mode(p_kind public.ai_check_kind, p_type text) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  s public.ai_moderation_settings;
  g record;
begin
  select * into s from public.ai_moderation_settings where id = 1;
  if s.agreement_floor is null then return 'live'; end if;
  select * into g from public.ai_agreement(p_kind, p_type);
  if g.answered >= s.agreement_min and g.agreed < g.answered * s.agreement_floor then
    return s.fallback;
  end if;
  return 'live';
end
$$;

/** Whether a school is under its daily and term caps (tasks and learners looked at together). */
create function public.ai_school_under_cap(p_org uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  s public.ai_moderation_settings;
  v_day timestamptz := (public.helper_today()::timestamp at time zone 'Africa/Johannesburg');
  v_term timestamptz := date_trunc('quarter', now());
  n_day int;
  n_term int;
begin
  select * into s from public.ai_moderation_settings where id = 1;
  if s.school_daily_cap is null and s.school_term_cap is null then return true; end if;
  with done as (
    select r.reviewed_at as at from public.task_ai_reviews r
      join public.assessment_tasks t on t.id = r.task_id
      join public.programmes p on p.id = t.programme_id
     where p.organisation_id = p_org and r.reviewed_at >= least(v_day, v_term)
    union all
    select u.taken_at from public.task_ai_runs u
      join public.assessment_tasks t on t.id = u.task_id
      join public.programmes p on p.id = t.programme_id
     where p.organisation_id = p_org and u.taken_at >= least(v_day, v_term)
    union all
    select x.reviewed_at from public.mark_ai_reviews x
     where x.reviewed_at >= least(v_day, v_term)
       and public.allocation_org(x.allocation_id) = p_org
    union all
    select u.taken_at from public.mark_ai_runs u
     where u.taken_at >= least(v_day, v_term)
       and public.allocation_org(u.allocation_id) = p_org
  )
  select count(*) filter (where at >= v_day), count(*) filter (where at >= v_term)
    into n_day, n_term from done;
  return (s.school_daily_cap is null or n_day < s.school_daily_cap)
     and (s.school_term_cap is null or n_term < s.school_term_cap);
end
$$;

-- The helper now says which prompt it uses, so the gate can check that prompt's calibration.
drop function public.ai_task_review_take(int);
create function public.ai_task_review_take(p_limit int default 5, p_prompt text default null)
returns table (run_id uuid, grade int, phase text, term int, slot_type text, title text,
  caps_codes text[], topic text, marks int, duration_minutes int, brief text, memo text,
  rubric_id text, lesson_id text, evidence jsonb, resources text, language text)
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.assessment_tasks;
  p public.programmes;
  v_run uuid;
  v_slot jsonb;
begin
  if not public.legal_switch_on('ai_moderation') then return; end if;
  for v in
    select t.* from public.assessment_tasks t
      join public.programmes pr on pr.id = t.programme_id
     where t.status = 'submitted'
       and public.ai_moderation_on(pr.organisation_id)
       and public.ai_calibration_ok('task', public.task_slot_type(t.id), null, p_prompt)
       and public.ai_check_mode('task', public.task_slot_type(t.id)) <> 'off'
       and public.ai_school_under_cap(pr.organisation_id)
       and not exists (select 1 from public.task_ai_reviews r
                        where r.task_id = t.id and r.version = t.version)
       and not exists (select 1 from public.task_ai_runs r
                        where r.task_id = t.id and r.version = t.version
                          and r.taken_at > now() - interval '15 minutes')
     order by t.submitted_at limit greatest(1, least(coalesce(p_limit, 5), 20))
       for update of t skip locked
  loop
    select * into p from public.programmes where id = v.programme_id;
    select s into v_slot from jsonb_array_elements(coalesce(p.approved_slots, p.slots)) s
     where s->>'id' = v.slot_id limit 1;
    insert into public.task_ai_runs (task_id, version) values (v.id, v.version)
      returning id into v_run;
    return query select v_run, p.grade, p.phase, (v_slot->>'term')::int, v_slot->>'type',
      v.title, v.caps_codes, v.topic, v.marks, v.duration_minutes, v.brief, v.memo,
      v.rubric_id, v.lesson_id, v.evidence, v.resources, v.language;
  end loop;
end
$$;

drop function public.ai_marking_take(int);
create function public.ai_marking_take(p_limit int default 5, p_prompt text default null)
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
       and public.ai_calibration_ok('marking', public.task_slot_type(al.task_id),
             public.mark_evidence_kind(al.id, x.learner_id), p_prompt)
       and public.ai_check_mode('marking', public.task_slot_type(al.task_id)) <> 'off'
       and public.ai_school_under_cap(public.allocation_org(al.id))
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

-- Findings for a task, now with the task type's mode: in 'advisory' or 'off' a blocking finding
-- is shown as advisory, and the screen says why.
drop function public.task_ai_findings_for(uuid);
create function public.task_ai_findings_for(p_task uuid)
returns table (version int, area public.ai_task_area, level public.ai_finding_level,
  finding text, fix text, agreed boolean, reviewed_at timestamptz, mode text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.assessment_tasks;
  v_org uuid;
  v_mode text;
begin
  select * into v from public.assessment_tasks where id = p_task;
  select p.organisation_id into v_org from public.programmes p where p.id = v.programme_id;
  if v.id is null or not public.is_org_staff(v_org) then
    raise exception 'only the school''s staff see this' using errcode = '42501';
  end if;
  if not public.ai_moderation_on(v_org) then return; end if;
  v_mode := public.ai_check_mode('task', public.task_slot_type(v.id));
  return query
    select f.version, f.area,
        case when v_mode <> 'live' and f.level = 'blocking'
             then 'advisory'::public.ai_finding_level else f.level end,
        f.finding, f.fix, f.agreed, r.reviewed_at, v_mode
      from public.task_ai_findings f
      join public.task_ai_reviews r on r.task_id = f.task_id and r.version = f.version
     where f.task_id = p_task and f.version = v.version
     order by case f.level when 'blocking' then 0 when 'advisory' then 1 else 2 end, f.area;
end
$$;

-- The markbook's state, now with whether this person is on the SMT (who say whether they agree
-- with the AI's view of a mark) and the task type's mode.
drop function public.marking_ai_state(uuid);
create function public.marking_ai_state(p_allocation uuid)
returns table (open boolean, can_ask boolean, requested_at timestamptz, smt boolean, mode text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v_org uuid;
  v_on boolean;
begin
  select * into a from public.task_allocations where id = p_allocation;
  v_org := public.allocation_org(a.id);
  if a.id is null or not (public.is_class_staff(a.class_id) or public.is_smt(v_org)) then
    raise exception 'only the class''s teacher and the SMT see this' using errcode = '42501';
  end if;
  v_on := public.ai_moderation_on(v_org);
  return query
    select v_on, v_on and public.is_class_staff(a.class_id),
        (select q.requested_at from public.mark_ai_requests q where q.allocation_id = a.id),
        public.is_smt(v_org), public.ai_check_mode('marking', public.task_slot_type(a.task_id));
end
$$;

/** The SMT says whether they agree with the AI's view of a learner's mark (§6.5). */
create function public.agree_ai_mark(p_allocation uuid, p_learner uuid, p_agree boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v_org uuid;
begin
  select * into a from public.task_allocations where id = p_allocation;
  v_org := public.allocation_org(a.id);
  if a.id is null or not public.is_smt(v_org) then
    raise exception 'only the SMT says this' using errcode = '42501';
  end if;
  if not public.ai_moderation_on(v_org) then
    raise exception 'AI moderation is not on for this school' using errcode = '22023';
  end if;
  update public.mark_ai_reviews
     set agreed = p_agree, agreed_by = public.current_adult(), agreed_at = now()
   where allocation_id = a.id and learner_id = p_learner and view is not null;
  if not found then
    raise exception 'the AI has not looked at this learner''s work' using errcode = '22023';
  end if;
  perform public.write_audit('assessment.ai_mark_agree', a.id::text, null,
    jsonb_build_object('learner', p_learner, 'agree', p_agree), null);
end
$$;

-- The report, now with the SMT's answer.
drop function public.marking_ai_report(uuid);
create function public.marking_ai_report(p_allocation uuid)
returns table (learner_id uuid, status public.mark_status, percent double precision,
  flags text[], for_ai boolean, view public.ai_mark_view, ai_percent double precision,
  confidence double precision, note text, reviewed_at timestamptz, in_sample boolean,
  requested_at timestamptz, response text, responded_at timestamptz, agreed boolean)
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
        q.requested_at, x.response, x.responded_at, x.agreed
      from rows x
     order by x.m_percent nulls first, x.learner_id;
end
$$;

-- --- Back office: calibration runs, settings, and the overview --------------------------------

/** The owner records a calibration run (the set and how it was moderated stay with the owner). */
create function public.record_ai_calibration(p_kind text, p_type text, p_evidence text,
  p_prompt text, p_items int, p_matched int, p_note text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner records calibration runs' using errcode = '42501';
  end if;
  insert into public.ai_calibrations (kind, task_type, evidence, prompt_version, items, matched,
    note, recorded_by)
  values (p_kind::public.ai_check_kind, p_type,
    nullif(p_evidence, '')::public.ai_evidence_kind, p_prompt, p_items, p_matched,
    nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning id into v_id;
  perform public.write_audit('assessment.ai_calibration', v_id::text, null,
    jsonb_build_object('kind', p_kind, 'type', p_type, 'evidence', p_evidence,
      'prompt', p_prompt, 'items', p_items, 'matched', p_matched), null);
  return v_id;
end
$$;

/** The owner changes the agreement floor, window, minimum, fallback and caps. */
create function public.ai_moderation_settings_update(p_changes jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
  k text;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner changes these settings' using errcode = '42501';
  end if;
  for k in select jsonb_object_keys(p_changes) loop
    if k not in ('agreement_floor', 'agreement_window', 'agreement_min', 'fallback',
                 'school_daily_cap', 'school_term_cap') then
      raise exception 'unknown setting %', k using errcode = '22023';
    end if;
  end loop;
  select to_jsonb(s) - 'updated_at' - 'updated_by' into v_before
    from public.ai_moderation_settings s where id = 1;
  -- A key present with null clears a floor or cap; a missing key keeps it.
  update public.ai_moderation_settings s set
    agreement_floor = case when p_changes ? 'agreement_floor'
      then (p_changes->>'agreement_floor')::numeric else s.agreement_floor end,
    agreement_window = coalesce((p_changes->>'agreement_window')::int, s.agreement_window),
    agreement_min = coalesce((p_changes->>'agreement_min')::int, s.agreement_min),
    fallback = coalesce(p_changes->>'fallback', s.fallback),
    school_daily_cap = case when p_changes ? 'school_daily_cap'
      then (p_changes->>'school_daily_cap')::int else s.school_daily_cap end,
    school_term_cap = case when p_changes ? 'school_term_cap'
      then (p_changes->>'school_term_cap')::int else s.school_term_cap end,
    updated_at = now(), updated_by = auth.uid()
   where id = 1;
  select to_jsonb(s) - 'updated_at' - 'updated_by' into v_after
    from public.ai_moderation_settings s where id = 1;
  perform public.write_audit('assessment.ai_moderation_settings', 'ai_moderation_settings',
    v_before, v_after, null);
end
$$;

/** For the back office: the settings, every calibration run, and agreement per kind and type. */
create function public.ai_moderation_overview() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'back office only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) - 'id' - 'updated_by' from public.ai_moderation_settings s
                  where id = 1),
    'calibrations', coalesce((select jsonb_agg(jsonb_build_object(
        'kind', c.kind, 'task_type', c.task_type, 'evidence', c.evidence,
        'prompt_version', c.prompt_version, 'items', c.items, 'matched', c.matched,
        'passed', c.matched * 10 >= c.items * 9, 'note', c.note,
        'recorded_at', c.recorded_at) order by c.recorded_at desc)
      from public.ai_calibrations c), '[]'::jsonb),
    'agreement', coalesce((select jsonb_agg(jsonb_build_object(
        'kind', k.kind, 'task_type', k.task_type, 'answered', g.answered, 'agreed', g.agreed,
        'mode', public.ai_check_mode(k.kind, k.task_type)) order by k.kind, k.task_type)
      from (select distinct c.kind, c.task_type from public.ai_calibrations c) k,
        lateral public.ai_agreement(k.kind, k.task_type) g), '[]'::jsonb));
end
$$;

revoke all on function public.task_slot_type(uuid),
  public.mark_evidence_kind(uuid, uuid),
  public.ai_calibration_ok(public.ai_check_kind, text, public.ai_evidence_kind, text),
  public.ai_agreement(public.ai_check_kind, text),
  public.ai_check_mode(public.ai_check_kind, text),
  public.ai_school_under_cap(uuid)
  from public, anon, authenticated;
revoke all on function public.ai_task_review_take(int, text), public.ai_marking_take(int, text)
  from public, anon, authenticated;
grant execute on function public.ai_task_review_take(int, text),
  public.ai_marking_take(int, text) to service_role;
revoke all on function public.task_ai_findings_for(uuid), public.marking_ai_state(uuid),
  public.agree_ai_mark(uuid, uuid, boolean), public.marking_ai_report(uuid),
  public.record_ai_calibration(text, text, text, text, int, int, text),
  public.ai_moderation_settings_update(jsonb), public.ai_moderation_overview()
  from public, anon;
grant execute on function public.task_ai_findings_for(uuid), public.marking_ai_state(uuid),
  public.agree_ai_mark(uuid, uuid, boolean), public.marking_ai_report(uuid),
  public.record_ai_calibration(text, text, text, text, int, int, text),
  public.ai_moderation_settings_update(jsonb), public.ai_moderation_overview()
  to authenticated;
