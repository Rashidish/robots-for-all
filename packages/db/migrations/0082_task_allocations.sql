-- Formal tasks, part 2 (assessment spec §5.3, FR-T4–T6; ASM-4b2). The school's staff publish the
-- learner brief of an approved task; a class's teacher allocates it to the class (every learner,
-- some learners, pairs or groups) with the date it opens and the date it is due. Learners see a
-- task only once its brief is published and its opening date has come (FR-T4), and they always
-- see the last approved version (a change waiting for approval never reaches them). Per learner,
-- the teacher may record the kind of attainment assessed (grade level, modified or alternate:
-- the type only, FR-T6) and other evidence (for example photos instead of written notes); the
-- learner sees only the evidence asked of them. Never the memo, never another learner's options.

alter table public.assessment_tasks add column brief_published_at timestamptz;

create type public.allocation_mode as enum ('individual', 'pairs', 'groups');
create type public.attainment as enum ('grade', 'modified', 'alternate');

create table public.task_allocations (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.assessment_tasks (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  mode public.allocation_mode not null default 'individual',
  -- Individual mode: null for the whole class, or the learners it is for.
  learners uuid[] check (learners is null or cardinality(learners) between 1 and 200),
  -- Pairs or groups: [[learner, ...], ...].
  groups jsonb,
  opens_at timestamptz not null,
  due_at timestamptz not null,
  allocated_by uuid references auth.users (id) on delete set null,
  allocated_at timestamptz not null default now(),
  unique (task_id, class_id),
  check (due_at > opens_at and due_at <= opens_at + interval '1 year'),
  check ((mode = 'individual') = (groups is null)),
  check (mode = 'individual' or learners is null)
);

create table public.task_learner_options (
  allocation_id uuid not null references public.task_allocations (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  attainment public.attainment not null default 'grade',
  -- Other evidence for this learner (the shape of a task's evidence), or null for the task's.
  evidence jsonb check (evidence is null or public.task_evidence_ok(evidence)),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (allocation_id, learner_id)
);

alter table public.task_allocations enable row level security;
alter table public.task_learner_options enable row level security;
revoke all on public.task_allocations, public.task_learner_options
  from public, anon, authenticated;

/** The last approved version of a task, as kept when it was approved (null if none yet). */
create function public.task_approved(p_task uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select tv.task || jsonb_build_object('version', tv.version)
    from public.assessment_task_versions tv
   where tv.task_id = p_task
   order by tv.version desc
   limit 1
$$;
revoke all on function public.task_approved(uuid) from public, anon, authenticated;

/** Open for learners: the brief is published and the opening date has come (FR-T4). */
create function public.allocation_open(a public.task_allocations) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select a.opens_at <= now() and exists (select 1 from public.assessment_tasks t
    where t.id = a.task_id and t.brief_published_at is not null)
$$;
revoke all on function public.allocation_open(public.task_allocations)
  from public, anon, authenticated;

/** Every learner a pairs or groups allocation names, once each (null if the shape is wrong). */
create function public.allocation_group_learners(p_groups jsonb, p_min int, p_max int)
returns uuid[]
language plpgsql immutable
set search_path = ''
as $$
declare
  g jsonb;
  v_all uuid[] := '{}';
begin
  if jsonb_typeof(p_groups) <> 'array' or jsonb_array_length(p_groups) not between 1 and 100 then
    return null;
  end if;
  for g in select * from jsonb_array_elements(p_groups) loop
    if jsonb_typeof(g) <> 'array' or jsonb_array_length(g) not between p_min and p_max then
      return null;
    end if;
    if exists (select 1 from jsonb_array_elements(g) x
        where jsonb_typeof(x) <> 'string'
           or x #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      return null;
    end if;
    v_all := v_all || array(select (x #>> '{}')::uuid from jsonb_array_elements(g) x);
  end loop;
  if cardinality(v_all) <> (select count(distinct u) from unnest(v_all) u) then
    return null;
  end if;
  return v_all;
end
$$;

/**
 * The school's staff publish the learner brief of a task with an approved version (FR-T4).
 * Learners see the last approved version's brief once an allocation opens.
 */
create function public.publish_task_brief(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select p.organisation_id into v_org
    from public.assessment_tasks t join public.programmes p on p.id = t.programme_id
   where t.id = p_id;
  if v_org is null or not public.is_org_staff(v_org) then
    raise exception 'only the school''s staff publish its briefs' using errcode = '42501';
  end if;
  if not public.formal_active(v_org) or public.task_approved(p_id) is null then
    raise exception 'publish the brief of an approved task' using errcode = '22023';
  end if;
  update public.assessment_tasks set brief_published_at = coalesce(brief_published_at, now())
   where id = p_id;
  perform public.write_audit('assessment.task_brief_publish', p_id::text, null, null, null);
end
$$;
revoke all on function public.publish_task_brief(uuid) from public, anon;
grant execute on function public.publish_task_brief(uuid) to authenticated;

/**
 * A class's teacher allocates an approved task to the class (FR-T5): every learner or some
 * (individual), pairs (2, or 3 for an odd one out) or groups (2 to 6). The same task in several
 * classes is a common task. Once it is open only the due date changes.
 */
create function public.allocate_task(p_task uuid, p_class uuid, p_mode public.allocation_mode,
  p_learners uuid[], p_groups jsonb, p_opens timestamptz, p_due timestamptz) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_named uuid[];
  a public.task_allocations;
begin
  select p.organisation_id into v_org
    from public.assessment_tasks t join public.programmes p on p.id = t.programme_id
   where t.id = p_task;
  if v_org is null or not public.is_class_staff(p_class) or not exists (
      select 1 from public.classes c where c.id = p_class and c.organisation_id = v_org) then
    raise exception 'only the class''s teacher at this school allocates its tasks'
      using errcode = '42501';
  end if;
  if not public.formal_active(v_org) or public.task_approved(p_task) is null then
    raise exception 'allocate an approved task' using errcode = '22023';
  end if;
  if p_mode = 'individual' then
    if p_groups is not null then
      raise exception 'groups are for pairs or groups' using errcode = '22023';
    end if;
    v_named := p_learners;
  elsif p_learners is not null then
    raise exception 'pairs and groups list their learners in groups' using errcode = '22023';
  else
    v_named := public.allocation_group_learners(p_groups,
      2, case when p_mode = 'pairs' then 3 else 6 end);
    if v_named is null then
      raise exception 'each learner once, in pairs of 2 (or 3) or groups of 2 to 6'
        using errcode = '22023';
    end if;
  end if;
  if v_named is not null and (cardinality(v_named) = 0 or exists (
      select 1 from unnest(v_named) u where not exists (select 1 from public.class_learners cl
        where cl.class_id = p_class and cl.learner_id = u))) then
    raise exception 'every learner must be in the class' using errcode = '22023';
  end if;
  if p_due is null or p_opens is null or p_due <= p_opens
      or p_due > p_opens + interval '1 year' then
    raise exception 'the due date comes after the opening date, within a year'
      using errcode = '22023';
  end if;

  select * into a from public.task_allocations
   where task_id = p_task and class_id = p_class for update;
  if a.id is null then
    insert into public.task_allocations (task_id, class_id, mode, learners, groups, opens_at,
        due_at, allocated_by)
      values (p_task, p_class, p_mode, p_learners, p_groups, p_opens, p_due,
        public.current_adult())
      returning * into a;
  elsif public.allocation_open(a) then
    if a.mode <> p_mode or a.learners is distinct from p_learners
        or a.groups is distinct from p_groups or a.opens_at <> p_opens then
      raise exception 'the task is open: only the due date can change' using errcode = '22023';
    end if;
    update public.task_allocations set due_at = p_due where id = a.id returning * into a;
  else
    update public.task_allocations
       set mode = p_mode, learners = p_learners, groups = p_groups, opens_at = p_opens,
           due_at = p_due, allocated_by = public.current_adult(), allocated_at = now()
     where id = a.id
     returning * into a;
    delete from public.task_learner_options o
     where o.allocation_id = a.id
       and not (o.learner_id = any (coalesce(v_named,
         array(select cl.learner_id from public.class_learners cl where cl.class_id = p_class))));
  end if;
  perform public.write_audit('assessment.task_allocate', a.id::text, null,
    jsonb_build_object('task', p_task, 'class', p_class, 'mode', p_mode,
      'learners', coalesce(cardinality(v_named), -1), 'opens', p_opens, 'due', p_due), null);
  return a.id;
end
$$;
revoke all on function public.allocate_task(uuid, uuid, public.allocation_mode, uuid[], jsonb,
  timestamptz, timestamptz) from public, anon;
grant execute on function public.allocate_task(uuid, uuid, public.allocation_mode, uuid[], jsonb,
  timestamptz, timestamptz) to authenticated;

/** The class's teacher takes back an allocation that hasn't opened yet. */
create function public.remove_allocation(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
begin
  select * into a from public.task_allocations where id = p_id for update;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher removes its tasks' using errcode = '42501';
  end if;
  if public.allocation_open(a) then
    raise exception 'the task is open already' using errcode = '22023';
  end if;
  delete from public.task_allocations where id = p_id;
  perform public.write_audit('assessment.task_unallocate', p_id::text, null,
    jsonb_build_object('task', a.task_id, 'class', a.class_id), null);
end
$$;
revoke all on function public.remove_allocation(uuid) from public, anon;
grant execute on function public.remove_allocation(uuid) to authenticated;

/** Is this learner one the allocation is for? */
create function public.allocation_has(a public.task_allocations, p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.class_learners cl
      where cl.class_id = a.class_id and cl.learner_id = p_learner)
    and case
      when a.mode = 'individual' then a.learners is null or p_learner = any (a.learners)
      else exists (select 1 from jsonb_array_elements(a.groups) g, jsonb_array_elements_text(g) x
        where x = p_learner::text)
    end
$$;
revoke all on function public.allocation_has(public.task_allocations, uuid)
  from public, anon, authenticated;

/**
 * Alternate assessment for one learner (FR-T6): the kind of attainment (the type only) and,
 * optionally, other evidence. Grade level with the task's evidence clears the row.
 */
create function public.set_learner_option(p_allocation uuid, p_learner uuid,
  p_attainment public.attainment, p_evidence jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher sets this' using errcode = '42501';
  end if;
  if not public.allocation_has(a, p_learner) then
    raise exception 'the task is not allocated to this learner' using errcode = '22023';
  end if;
  if p_evidence is not null and not public.task_evidence_ok(p_evidence) then
    raise exception 'the evidence asked for is not valid' using errcode = '22023';
  end if;
  if p_attainment = 'grade' and p_evidence is null then
    delete from public.task_learner_options
     where allocation_id = p_allocation and learner_id = p_learner;
  else
    insert into public.task_learner_options (allocation_id, learner_id, attainment, evidence,
        set_by)
      values (p_allocation, p_learner, p_attainment, p_evidence, public.current_adult())
      on conflict (allocation_id, learner_id) do update
        set attainment = excluded.attainment, evidence = excluded.evidence,
            set_by = excluded.set_by, set_at = now();
  end if;
  -- The audit log keeps that something changed for this allocation, never the learner's type.
  perform public.write_audit('assessment.task_learner_option', p_allocation::text, null, null,
    null);
end
$$;
revoke all on function public.set_learner_option(uuid, uuid, public.attainment, jsonb)
  from public, anon;
grant execute on function public.set_learner_option(uuid, uuid, public.attainment, jsonb)
  to authenticated;

/**
 * For a class's teacher: the school's approved tasks for the class's grades this year and next,
 * each with this class's allocation (if any), whether it is open, and the learner options.
 */
create function public.class_formal_tasks(p_class uuid)
returns table (task_id uuid, year int, grade int, slot_id text, title text, version int,
  marks int, duration_minutes int, evidence jsonb, brief_published_at timestamptz,
  allocation_id uuid, mode public.allocation_mode, learners uuid[], groups jsonb,
  opens_at timestamptz, due_at timestamptz, is_open boolean, options jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select c.organisation_id into v_org from public.classes c where c.id = p_class;
  if v_org is null or not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher sees this' using errcode = '42501';
  end if;
  return query
    with approved as (
      select t.id, p.year, p.grade, t.slot_id, t.brief_published_at,
          public.task_approved(t.id) as v
        from public.assessment_tasks t
        join public.programmes p on p.id = t.programme_id
       where p.organisation_id = v_org
         and p.year >= extract(year from now() at time zone 'Africa/Johannesburg')::int)
    select ap.id, ap.year, ap.grade, ap.slot_id, ap.v->>'title', (ap.v->>'version')::int,
        (ap.v->>'marks')::int, (ap.v->>'duration_minutes')::int, ap.v->'evidence',
        ap.brief_published_at, a.id, a.mode, a.learners, a.groups, a.opens_at, a.due_at,
        coalesce(public.allocation_open(a), false),
        coalesce((select jsonb_agg(jsonb_build_object('learner_id', o.learner_id,
            'attainment', o.attainment, 'evidence', o.evidence))
          from public.task_learner_options o where o.allocation_id = a.id), '[]'::jsonb)
      from approved ap
      left join public.task_allocations a on a.task_id = ap.id and a.class_id = p_class
     where ap.v is not null
     order by ap.year, ap.grade, ap.slot_id;
end
$$;
revoke all on function public.class_formal_tasks(uuid) from public, anon;
grant execute on function public.class_formal_tasks(uuid) to authenticated;

/**
 * For a signed-in learner: the open formal tasks allocated to them, from the last approved
 * version (never the memo), with their own evidence and their group's nicknames.
 */
create function public.my_formal_tasks()
returns table (allocation_id uuid, school text, title text, topic text, marks int,
  duration_minutes int, brief text, rubric_id text, evidence jsonb, language text,
  opens_at timestamptz, due_at timestamptz, mode public.allocation_mode, partners text[])
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select a.*, public.task_approved(a.task_id) as v
      from public.task_allocations a
      join public.class_learners cl
        on cl.class_id = a.class_id and cl.learner_id = public.current_learner()
     where public.allocation_has(a, public.current_learner())
       and public.allocation_open(a)
       and a.due_at > now() - interval '30 days')
  select m.id, o.name, m.v->>'title', m.v->>'topic', (m.v->>'marks')::int,
      (m.v->>'duration_minutes')::int, m.v->>'brief', m.v->>'rubric_id',
      coalesce(opt.evidence, m.v->'evidence'), m.v->>'language', m.opens_at, m.due_at, m.mode,
      case when m.mode = 'individual' then '{}'::text[] else array(
        select l.nickname from jsonb_array_elements(m.groups) g
          cross join jsonb_array_elements_text(g) x
          join public.learners l on l.id = x::uuid
         where g ? public.current_learner()::text and x <> public.current_learner()::text
         order by l.nickname) end
    from mine m
    join public.classes c on c.id = m.class_id
    join public.organisations o on o.id = c.organisation_id
    left join public.task_learner_options opt
      on opt.allocation_id = m.id and opt.learner_id = public.current_learner()
   where m.v is not null
   order by m.due_at
$$;
revoke all on function public.my_formal_tasks() from public, anon;
grant execute on function public.my_formal_tasks() to authenticated;

drop function public.programme_tasks(uuid);

/** A programme's tasks, for the school's staff (the memo included: staff only); now with when
 * the brief was published. */
create function public.programme_tasks(p_programme uuid)
returns table (id uuid, slot_id text, version int, status public.task_status, title text,
  caps_codes text[], topic text, marks int, duration_minutes int, brief text, memo text,
  rubric_id text, lesson_id text, evidence jsonb, resources text, language text,
  return_note text, saved_by_code text, saved_at timestamptz, submitted_at timestamptz,
  approved_by_code text, approved_at timestamptz, approved_versions int, i_saved boolean,
  brief_published_at timestamptz)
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
        t.saved_by = public.current_adult(), t.brief_published_at
      from public.assessment_tasks t
      left join public.adults sa on sa.user_id = t.saved_by
      left join public.adults ap on ap.user_id = t.approved_by
     where t.programme_id = p_programme
     order by t.slot_id;
end
$$;
revoke all on function public.programme_tasks(uuid) from public, anon;
grant execute on function public.programme_tasks(uuid) to authenticated;
