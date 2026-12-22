-- Teachers switch the lab's guide off for a task (electronics lab EL-24, EL-h4): a class's teacher
-- may hide *Build it step by step* for one allocation of a formal task, so learners show they can
-- build the circuit without it. The setting belongs to the allocation (the task given to this
-- class), not to the approved task, so it never starts a new task version. Learners' phones get it
-- with their open tasks (my_formal_tasks), and the lab on that task's lesson page leaves the guide
-- out while the task is open. It is a teaching setting, not a lock: nothing secret is hidden, and
-- the learner's hand-in is checked as before. Otherwise as 0085 and 0086.

alter table public.task_allocations add column lab_guide boolean not null default true;

/** The class's teacher shows or hides *Build it step by step* for one allocation. */
create function public.set_allocation_lab_guide(p_allocation uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
begin
  select * into a from public.task_allocations where id = p_allocation for update;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher changes its tasks' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'say whether the guide shows' using errcode = '22023';
  end if;
  if a.lab_guide = p_on then
    return;
  end if;
  update public.task_allocations set lab_guide = p_on where id = a.id;
  perform public.write_audit('assessment.allocation_lab_guide', a.id::text,
    jsonb_build_object('lab_guide', a.lab_guide), jsonb_build_object('lab_guide', p_on), null);
end
$$;
revoke all on function public.set_allocation_lab_guide(uuid, boolean) from public, anon;
grant execute on function public.set_allocation_lab_guide(uuid, boolean) to authenticated;

drop function public.class_formal_tasks(uuid);

create function public.class_formal_tasks(p_class uuid)
returns table (task_id uuid, year int, grade int, slot_id text, title text, version int,
  marks int, duration_minutes int, evidence jsonb, brief_published_at timestamptz,
  allocation_id uuid, mode public.allocation_mode, learners uuid[], groups jsonb,
  opens_at timestamptz, due_at timestamptz, is_open boolean, options jsonb, lesson_id text,
  lab_guide boolean)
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
          from public.task_learner_options o where o.allocation_id = a.id), '[]'::jsonb),
        ap.v->>'lesson_id', coalesce(a.lab_guide, true)
      from approved ap
      left join public.task_allocations a on a.task_id = ap.id and a.class_id = p_class
     where ap.v is not null
     order by ap.year, ap.grade, ap.slot_id;
end
$$;
revoke all on function public.class_formal_tasks(uuid) from public, anon;
grant execute on function public.class_formal_tasks(uuid) to authenticated;

drop function public.my_formal_tasks();

create function public.my_formal_tasks()
returns table (allocation_id uuid, school text, title text, topic text, marks int,
  duration_minutes int, brief text, rubric_id text, evidence jsonb, language text,
  opens_at timestamptz, due_at timestamptz, mode public.allocation_mode, partners text[],
  handed_in_version int, handed_in_at timestamptz, late boolean, locked boolean,
  reopened boolean, lesson_id text, lab_guide boolean)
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
        where r.allocation_id = m.id and r.learner_id = public.current_learner()),
      m.v->>'lesson_id', m.lab_guide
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
