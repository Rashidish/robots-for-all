-- The learner hands in a school task from their own page (submissions SUB-3b2): the task's
-- lesson comes with it, so the hand-in screen can offer the program from that lesson's editor
-- draft. Otherwise as 0084.

drop function public.my_formal_tasks();
create function public.my_formal_tasks()
returns table (allocation_id uuid, school text, title text, topic text, marks int,
  duration_minutes int, brief text, rubric_id text, evidence jsonb, language text,
  opens_at timestamptz, due_at timestamptz, mode public.allocation_mode, partners text[],
  handed_in_version int, handed_in_at timestamptz, late boolean, locked boolean,
  reopened boolean, lesson_id text)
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
      m.v->>'lesson_id'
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
