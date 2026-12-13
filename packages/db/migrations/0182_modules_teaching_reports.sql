-- Modules MOD-c3 (docs/specs/modules.md MOD-14 to MOD-17): submissions, formal assessment,
-- certificates and reports use the check. Nothing is deleted; work already done stays readable.
--
-- Submissions: a new hand-in (a lesson's, or one a teacher collects) is refused while
-- submissions are off for the learner (or the class's organisation, for Collect). The phone keeps
-- it in its outbox, so it goes in once the module is back on (MOD-15). School tasks follow formal
-- assessment instead. Files for a hand-in already in carry on.
-- Formal assessment: formal_active now also needs the module, so every write (programmes, tasks,
-- allocations, moderation, admission numbers, notes, enrolling) stops at once; the enrolment test
-- itself is formal_enrolled, which the status, the SA-SAMS sheet and the teacher file read, so
-- records stay readable.
-- Certificates: no new verification code while certificates are off for the learner; a
-- certificate already issued can be printed again.
-- Reports: a foundation's impact report and its monthly reports need impact_reports and
-- monthly_reports; reports already made stay readable. Our own back-office reports are ours,
-- not an organisation's, and are not modules.

/** The school is enrolled for formal assessment this year on the current statement. */
create function public.formal_enrolled(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select e.formal and e.withdrawn_at is null
      and e.statement_version = public.formal_statement_version()
      and e.confirmed_year >= extract(year from now() at time zone 'Africa/Johannesburg')::int
    from public.formal_enrolments e where e.organisation_id = p_org), false)
$$;
revoke all on function public.formal_enrolled(uuid) from public, anon, authenticated;

/** Enrolled, and the formal assessment module is on for the school: new work may be done. */
create or replace function public.formal_active(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.formal_enrolled(p_org) and public.module_on('formal_assessment', p_org)
$$;

create or replace function public.accept_formal(p_org uuid, p_version text, p_admission_numbers boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_principal(p_org) then
    raise exception 'only the school''s principal enrols it for formal assessment'
      using errcode = '42501';
  end if;
  if not exists (select 1 from public.organisations o where o.id = p_org and o.kind = 'school'
      and o.verified_at is not null) then
    raise exception 'formal assessment needs a verified school (EMIS number)' using errcode = '42501';
  end if;
  if not public.module_on('formal_assessment', p_org) then
    raise exception 'Formal assessment is not switched on for this school' using errcode = '22023';
  end if;
  if p_version is distinct from public.formal_statement_version() then
    raise exception 'read the current statement (version %) first', public.formal_statement_version()
      using errcode = '22023';
  end if;
  insert into public.formal_enrolments as e (organisation_id, statement_version, accepted_by,
      confirmed_year, formal, admission_numbers)
    values (p_org, p_version, public.current_adult(),
      extract(year from now() at time zone 'Africa/Johannesburg')::int, true,
      coalesce(p_admission_numbers, false))
  on conflict (organisation_id) do update
    set statement_version = excluded.statement_version, accepted_by = excluded.accepted_by,
        accepted_at = now(), confirmed_year = excluded.confirmed_year, formal = true,
        admission_numbers = excluded.admission_numbers, withdrawn_at = null;
  perform public.formal_record(p_org, 'accepted');
end
$$;

create or replace function public.formal_status(p_org uuid)
returns table (active boolean, formal boolean, statement_version text, current_version text,
  needs_acceptance boolean, accepted_at timestamptz, accepted_by_code text, confirmed_year int,
  admission_numbers boolean, ai_moderation boolean, scans boolean, district_agreed_at timestamptz,
  withdrawn_at timestamptz, i_am_principal boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only the school''s staff see this' using errcode = '42501';
  end if;
  return query
    select public.formal_active(p_org), coalesce(e.formal, false), e.statement_version,
        public.formal_statement_version(),
        coalesce(e.formal, false) and not public.formal_enrolled(p_org),
        e.accepted_at, a.staff_code, e.confirmed_year,
        coalesce(e.admission_numbers, false), coalesce(e.ai_moderation, false),
        coalesce(e.scans, false), e.district_agreed_at, e.withdrawn_at,
        public.is_principal(p_org)
      from (select 1) one
      left join public.formal_enrolments e on e.organisation_id = p_org
      left join public.adults a on a.user_id = e.accepted_by;
end
$$;

create or replace function public.sa_sams_rows(p_class uuid, p_by uuid)
returns table (learner_id uuid, learner_code text, certificate_name bytea, key_version int,
  admission_id uuid, admission_number bytea, admission_key int,
  results jsonb, class_name text, school text, grade int)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_keeps boolean;
  v_n int;
begin
  if not public.legal_switch_on('named_records') then
    raise exception 'named records are switched off' using errcode = '42501';
  end if;
  select c.organisation_id into v_org from public.classes c where c.id = p_class;
  if v_org is null or not (
      exists (select 1 from public.class_staff s where s.class_id = p_class and s.user_id = p_by)
      or exists (select 1 from public.organisation_staff s
        where s.organisation_id = v_org and s.user_id = p_by and s.role in ('principal', 'dh'))) then
    raise exception 'only the class''s teacher or the school''s SMT prints its SA-SAMS sheet'
      using errcode = '42501';
  end if;
  v_keeps := public.formal_enrolled(v_org) and coalesce((select e.admission_numbers
    from public.formal_enrolments e where e.organisation_id = v_org), false);
  return query
    select r.learner_id, r.learner_code, r.certificate_name, r.key_version,
        a.id, a.number, a.key_version, r.results, r.class_name, r.school, r.grade
      from public.record_sheet_rows_inner(p_class) r
      left join public.admission_numbers a
        on v_keeps and a.learner_id = r.learner_id and a.organisation_id = v_org
     order by r.learner_code;
  get diagnostics v_n = row_count;
  insert into public.named_prints (kind, class_id, printed_by, staff_code, names_printed)
    values ('sa_sams', p_class, p_by,
      (select a.staff_code from public.adults a where a.user_id = p_by), v_n);
  perform public.write_audit('records.print', p_class::text, null,
    jsonb_build_object('kind', 'sa_sams', 'names', v_n), null);
end
$$;

create or replace function public.teacher_file(p_class uuid)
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
  if not public.formal_enrolled(o.id) then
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

-- Submissions: checked as each new hand-in is written.
create function public.submissions_module_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid;
  v_org uuid;
begin
  if new.allocation_id is not null then return new; end if;
  if new.class_id is not null then
    select c.organisation_id into v_org from public.classes c where c.id = new.class_id;
    if not public.module_on('submissions', v_org) then
      raise exception 'Handing in work is not switched on for this school';
    end if;
    return new;
  end if;
  foreach v_learner in array new.learner_ids loop
    if not public.module_on_for_learner('submissions', v_learner) then
      raise exception 'Handing in work is not switched on for your school';
    end if;
  end loop;
  return new;
end
$$;
revoke all on function public.submissions_module_guard() from public, anon, authenticated;
create trigger submissions_module_guard before insert on public.submissions
  for each row execute function public.submissions_module_guard();

-- Certificates: checked as each new badge certificate's code is written.
create function public.certificate_codes_module_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid;
begin
  if new.badge_award_id is null then return new; end if;
  select a.learner_id into v_learner from public.badge_awards a where a.id = new.badge_award_id;
  if v_learner is not null and not public.module_on_for_learner('certificates', v_learner) then
    raise exception 'Certificates are not switched on for this learner''s school';
  end if;
  return new;
end
$$;
revoke all on function public.certificate_codes_module_guard() from public, anon, authenticated;
create trigger certificate_codes_module_guard before insert on public.certificate_codes
  for each row execute function public.certificate_codes_module_guard();

create or replace function public.certificates_for(p_by uuid, p_award uuid default null,
  p_class uuid default null, p_badge text default null)
returns table (award_id uuid, learner_id uuid, badge_id text, awarded_at timestamptz,
  code text, certificate_name bytea, key_version int, language text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if (p_award is null) = (p_class is null) then
    raise exception 'ask for one award or one class' using errcode = '22023';
  end if;
  if p_class is not null and not exists (
       select 1 from public.class_staff where class_id = p_class and user_id = p_by) then
    raise exception 'only the class''s teachers and coaches can print its certificates' using errcode = '42501';
  end if;
  return query
    select a.id, l.id, a.badge_id, a.awarded_at,
           (select c.code from public.certificate_codes c
             where c.badge_award_id = a.id and c.revoked_at is null
             order by c.issued_on desc limit 1),
           case when public.has_consent(l.id, 'name') then l.certificate_name end,
           case when public.has_consent(l.id, 'name') then l.certificate_name_key_version end,
           l.language
      from public.badge_awards a
      join public.learners l on l.id = a.learner_id
     where a.revoked_at is null
       and public.has_consent(l.id, 'record')
       and (
         (p_award is not null and a.id = p_award and (
            exists (select 1 from public.learner_guardians g where g.learner_id = l.id and g.user_id = p_by)
            or exists (select 1 from public.class_learners cl
                         join public.class_staff s on s.class_id = cl.class_id
                        where cl.learner_id = l.id and s.user_id = p_by
                          and public.has_consent(l.id, 'class', cl.class_id))))
         or (p_class is not null
             and exists (select 1 from public.class_learners cl
                          where cl.class_id = p_class and cl.learner_id = l.id)
             and public.has_consent(l.id, 'class', p_class)
             and (p_badge is null or a.badge_id = p_badge))
       )
       -- Modules MOD-15: a certificate already issued (it has a code) can always be printed again;
       -- a new one only while certificates are on for the learner.
       and (exists (select 1 from public.certificate_codes c
                     where c.badge_award_id = a.id and c.revoked_at is null)
            or public.module_on_for_learner('certificates', l.id))
     order by lower(l.nickname), a.awarded_at;
end
$$;

-- A foundation's own impact report (FO-g1) needs impact_reports; owners can still look.
alter function public.foundation_impact_cells(uuid, text, date, date, text[], jsonb)
  rename to foundation_impact_cells_inner;
revoke all on function public.foundation_impact_cells_inner(uuid, text, date, date, text[], jsonb)
  from public, anon, authenticated;

create function public.foundation_impact_cells(p_org uuid, p_measure text, p_from date,
  p_to date, p_splits text[] default '{}', p_filters jsonb default '{}')
returns table (cell jsonb, value bigint, suppressed boolean)
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') and not public.module_on('impact_reports', p_org) then
    raise exception 'Impact reports are not switched on for this foundation' using errcode = '22023';
  end if;
  return query select * from public.foundation_impact_cells_inner(p_org, p_measure, p_from, p_to,
    p_splits, p_filters);
end
$$;
revoke all on function public.foundation_impact_cells(uuid, text, date, date, text[], jsonb)
  from public, anon;
grant execute on function public.foundation_impact_cells(uuid, text, date, date, text[], jsonb)
  to authenticated;

create or replace function public.foundation_monthly_make(p_now timestamptz default now()) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := (date_trunc('month', p_now at time zone 'Africa/Johannesburg')
    - interval '1 month')::date;
  v_org uuid;
  v_n int := 0;
begin
  if not public.legal_switch_on('foundations') then
    return 0;
  end if;
  for v_org in
    select o.id from public.organisations o
     where o.kind::text = 'foundation' and o.verified_at is not null
       and public.foundation_licence_in_month(o.id, v_month)
       and public.module_on('monthly_reports', o.id)
       and not exists (select 1 from public.foundation_monthly_reports r
                        where r.organisation_id = o.id and r.month = v_month)
  loop
    perform public.foundation_monthly_make_one(v_org, v_month, null);
    perform public.write_audit('foundation.monthly_report_made', 'foundation:' || v_org, null,
      jsonb_build_object('month', v_month), null);
    v_n := v_n + 1;
  end loop;
  return v_n;
end
$$;

create or replace function public.make_foundation_monthly_report(p_org uuid, p_month date) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_id uuid;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner makes a foundation''s monthly report' using errcode = '42501';
  end if;
  if not public.is_foundation_org(p_org) then
    raise exception 'not a foundation' using errcode = '22023';
  end if;
  if v_month >= date_trunc('month', now() at time zone 'Africa/Johannesburg')::date then
    raise exception 'a monthly report is made once the month is over' using errcode = '22023';
  end if;
  if not public.legal_switch_on('foundations') then
    raise exception 'foundations are switched off' using errcode = '42501';
  end if;
  if not public.module_on('monthly_reports', p_org) then
    raise exception 'monthly reports are not switched on for this foundation' using errcode = '22023';
  end if;
  v_id := public.foundation_monthly_make_one(p_org, v_month, auth.uid());
  perform public.write_audit('foundation.monthly_report_made', 'foundation:' || p_org, null,
    jsonb_build_object('month', v_month, 'by_owner', true), null);
  return v_id;
end
$$;
