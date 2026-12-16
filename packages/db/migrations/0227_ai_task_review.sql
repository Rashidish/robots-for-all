-- AI first moderation of formal tasks (assessment ASM-8a; spec §6.1, §6.2; lawyer review §3.2):
-- before the principal or a DH sees a submitted task, the helper service checks it and records a
-- finding per area (CAPS codes, brief, rubric and memo agreeing, mark totals, cognitive demand,
-- language level, alternate versions, a printable version, equipment, evidence): blocking,
-- advisory or OK, each with a suggested fix. The findings are advice for adults only; the DH
-- decides (moderate_task is unchanged) and records whether they agree with each finding, which
-- is the agreement tracking the calibration gate reads (ASM-8c).
--   * Behind the `ai_moderation` legal switch, off until the lawyer signs off, and only for
--     schools that opted in to AI moderation (opt-in B, with the district's agreement).
--   * A task holds no learner's data: the helper takes the task's own words under a random run id,
--     valid 15 minutes, never with the school's name or a staff member's name or Staff ID.
--   * The model's words are shown to the school's staff only, never to learners.

insert into public.legal_switches (key, about, review_ref) values
  ('ai_moderation',
   'AI first moderation in formal assessment: tasks (ASM-8a), then marking (ASM-8b), through the helper service under random ids, for schools that opted in with the district''s agreement (assessment §6).',
   'AI moderation in formal assessment (lawyer review §3.2)');

create type public.ai_finding_level as enum ('blocking', 'advisory', 'ok');
create type public.ai_task_area as enum ('caps', 'consistency', 'marks', 'demand', 'language',
  'alternates', 'printable', 'equipment', 'evidence');

/** May this school's tasks be checked by AI: the switch on, formal and opted in to B. */
create function public.ai_moderation_on(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.legal_switch_on('ai_moderation') and public.formal_active(p_org)
    and coalesce((select e.ai_moderation and e.district_agreed_at is not null
                    from public.formal_enrolments e where e.organisation_id = p_org), false)
$$;
revoke all on function public.ai_moderation_on(uuid) from public, anon, authenticated;

-- One run of the helper on one version of a task: the id is the only handle the AI's side has.
create table public.task_ai_runs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.assessment_tasks (id) on delete cascade,
  version int not null,
  taken_at timestamptz not null default now()
);
create index task_ai_runs_task on public.task_ai_runs (task_id, version);
alter table public.task_ai_runs enable row level security;
revoke all on public.task_ai_runs from public, anon, authenticated;

-- The review of one version of a task, and its findings (one per area).
create table public.task_ai_reviews (
  task_id uuid not null references public.assessment_tasks (id) on delete cascade,
  version int not null,
  model text not null,
  prompt_version text not null check (prompt_version ~ '^[a-z]+-[0-9]+$'),
  reviewed_at timestamptz not null default now(),
  primary key (task_id, version)
);
create table public.task_ai_findings (
  task_id uuid not null,
  version int not null,
  area public.ai_task_area not null,
  level public.ai_finding_level not null,
  finding text not null check (length(btrim(finding)) between 1 and 400),
  fix text check (fix is null or length(fix) <= 400),
  -- The DH's view of the finding (§6.5 agreement tracking): null until they say.
  agreed boolean,
  agreed_by uuid references auth.users (id) on delete set null,
  agreed_at timestamptz,
  primary key (task_id, version, area),
  foreign key (task_id, version) references public.task_ai_reviews (task_id, version)
    on delete cascade
);
alter table public.task_ai_reviews enable row level security;
alter table public.task_ai_findings enable row level security;
revoke all on public.task_ai_reviews, public.task_ai_findings from public, anon, authenticated;

/** Submitted tasks waiting for a review, for the helper service: each under a new random run id. */
create function public.ai_task_review_take(p_limit int default 5)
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

/**
 * The helper records a run's findings: [{ area, level, finding, fix }], one per area. A stale run,
 * a task changed since, or the switch off records nothing.
 */
create function public.ai_task_review_record(p_run uuid, p_findings jsonb, p_model text,
  p_prompt text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.task_ai_runs;
  f jsonb;
begin
  if not public.legal_switch_on('ai_moderation') then return false; end if;
  select * into r from public.task_ai_runs
   where id = p_run and taken_at > now() - interval '15 minutes';
  if r.id is null then return false; end if;
  if not exists (select 1 from public.assessment_tasks t
                  where t.id = r.task_id and t.version = r.version and t.status = 'submitted') then
    delete from public.task_ai_runs where id = p_run;
    return false;
  end if;
  if jsonb_typeof(p_findings) <> 'array' or jsonb_array_length(p_findings) not between 1 and 9 then
    raise exception 'findings: one to nine' using errcode = '22023';
  end if;
  insert into public.task_ai_reviews (task_id, version, model, prompt_version)
    values (r.task_id, r.version, p_model, p_prompt)
    on conflict (task_id, version) do nothing;
  for f in select * from jsonb_array_elements(p_findings) loop
    insert into public.task_ai_findings (task_id, version, area, level, finding, fix)
    values (r.task_id, r.version, (f->>'area')::public.ai_task_area,
      (f->>'level')::public.ai_finding_level, left(btrim(f->>'finding'), 400),
      nullif(left(btrim(coalesce(f->>'fix', '')), 400), ''))
    on conflict (task_id, version, area) do nothing;
  end loop;
  delete from public.task_ai_runs where id = p_run;
  return true;
end
$$;

/** A task's AI findings for its current version, for the school's staff (advice; the DH decides). */
create function public.task_ai_findings_for(p_task uuid)
returns table (version int, area public.ai_task_area, level public.ai_finding_level,
  finding text, fix text, agreed boolean, reviewed_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.assessment_tasks;
  v_org uuid;
begin
  select * into v from public.assessment_tasks where id = p_task;
  select p.organisation_id into v_org from public.programmes p where p.id = v.programme_id;
  if v.id is null or not public.is_org_staff(v_org) then
    raise exception 'only the school''s staff see this' using errcode = '42501';
  end if;
  if not public.ai_moderation_on(v_org) then return; end if;
  return query
    select f.version, f.area, f.level, f.finding, f.fix, f.agreed, r.reviewed_at
      from public.task_ai_findings f
      join public.task_ai_reviews r on r.task_id = f.task_id and r.version = f.version
     where f.task_id = p_task and f.version = v.version
     order by case f.level when 'blocking' then 0 when 'advisory' then 1 else 2 end, f.area;
end
$$;

/** The principal or a DH records whether they agree with a finding (§6.5): theirs to change. */
create function public.agree_ai_finding(p_task uuid, p_area text, p_agree boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.assessment_tasks;
  v_org uuid;
begin
  select * into v from public.assessment_tasks where id = p_task;
  select p.organisation_id into v_org from public.programmes p where p.id = v.programme_id;
  if v.id is null or not public.is_smt(v_org) then
    raise exception 'only the principal or a Departmental Head' using errcode = '42501';
  end if;
  if v.saved_by = public.current_adult() then
    raise exception 'someone else moderates a task you wrote' using errcode = '42501';
  end if;
  update public.task_ai_findings
     set agreed = p_agree, agreed_by = public.current_adult(), agreed_at = now()
   where task_id = p_task and version = v.version and area::text = p_area;
  if not found then
    raise exception 'no such finding' using errcode = '22023';
  end if;
  perform public.write_audit('assessment.ai_finding_agree', p_task::text, null,
    jsonb_build_object('version', v.version, 'area', p_area, 'agree', p_agree), null);
end
$$;

revoke all on function public.task_ai_findings_for(uuid), public.agree_ai_finding(uuid, text, boolean)
  from public, anon;
grant execute on function public.task_ai_findings_for(uuid),
  public.agree_ai_finding(uuid, text, boolean) to authenticated;
revoke all on function public.ai_task_review_take(int),
  public.ai_task_review_record(uuid, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.ai_task_review_take(int),
  public.ai_task_review_record(uuid, jsonb, text, text) to service_role;
