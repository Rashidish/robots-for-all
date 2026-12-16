-- Scanned paper scripts in AI first moderation of marking (assessment ASM-9c; FR-M6, §6.3):
-- when a school has opt-in C and the `script_scans` switch is on, the AI sees the scanned pages
-- of a learner's paper script with the teacher's marks (up to six pages, grey, the name covered
-- on the phone). Work with scans is the `scan` kind of evidence, calibrated on its own (ASM-8c1):
-- the AI doesn't look at it until a calibration run for scans has matched 90%.
--   * Both switches are checked by the server when the work is taken and again when the files
--     service asks for the pages (`ai_marking_run_keys`), so turning either off stops it.
--   * The learner's parent consent for AI checks still applies (has_ai_checks_consent).

/** The pages of a learner's scanned script the AI may see: both switches on, opt-in C. */
create function public.ai_scan_keys(p_allocation uuid, p_learner uuid) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select s.object_key from public.script_scans s
   where s.allocation_id = p_allocation and s.learner_id = p_learner
     and public.scans_on(public.allocation_org(p_allocation))
     and public.ai_moderation_on(public.allocation_org(p_allocation))
   order by s.page limit 6
$$;

/** The evidence a learner's work is: scanned pages first, then photos, else digital. */
create or replace function public.mark_evidence_kind(p_allocation uuid, p_learner uuid)
returns public.ai_evidence_kind
language sql stable security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.ai_scan_keys(p_allocation, p_learner))
      then 'scan'::public.ai_evidence_kind
    when exists (
      select 1 from public.submission_items i
       where i.submission_id = public.allocation_hand_in(p_allocation, p_learner)
         and i.type = 'photo' and i.hidden_at is null and not i.is_test
         and public.ai_check_photo_ok(i.face_check))
      then 'photo'::public.ai_evidence_kind
    else 'digital'::public.ai_evidence_kind end
$$;

-- The work for the AI, now with the scanned pages.
drop function public.ai_marking_take(int, text);
create function public.ai_marking_take(p_limit int default 5, p_prompt text default null)
returns table (run_id uuid, grade int, title text, marks int, brief text, memo text,
  rubric_id text, scores jsonb, percent double precision, runs boolean, notes text[],
  code_key text, photo_keys text[], scan_keys text[])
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
             order by i.position limit 4),
      array(select k from public.ai_scan_keys(r.allocation_id, r.learner_id) k);
  end loop;
end
$$;

/** The files the helper may fetch for a run: the program, checked photos and scanned pages. */
create or replace function public.ai_marking_run_keys(p_run uuid) returns setof text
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
  union all
  select k
    from public.mark_ai_runs u, public.ai_scan_keys(u.allocation_id, u.learner_id) k
   where u.id = p_run and u.taken_at > now() - interval '15 minutes'
     and public.legal_switch_on('ai_moderation')
$$;

revoke all on function public.ai_scan_keys(uuid, uuid), public.ai_marking_take(int, text)
  from public, anon, authenticated;
grant execute on function public.ai_scan_keys(uuid, uuid), public.ai_marking_take(int, text)
  to service_role;
