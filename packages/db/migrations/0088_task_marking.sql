-- The offline markbook (assessment ASM-5c1, FR-M1): how a task given to a class is marked, from
-- its last approved version: out of its total marks, with a rubric or checklist from the library
-- (the words come with the site), or with the school's own rubric (its kind and criteria). For
-- the class's staff only.

create function public.task_marking(p_allocation uuid)
returns table (title text, marks int, rubric_id text, school_rubric_kind text,
  school_criteria jsonb, slot_id text, version int)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v jsonb;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher sees this' using errcode = '42501';
  end if;
  v := public.task_approved(a.task_id);
  return query
    select v->>'title', (v->>'marks')::int, v->>'rubric_id', r.kind, r.criteria,
        t.slot_id, (v->>'version')::int
      from public.assessment_tasks t
      left join public.school_rubrics r on r.id = (v->>'school_rubric_id')::uuid
     where t.id = a.task_id;
end;
$$;
revoke all on function public.task_marking(uuid) from public, anon;
grant execute on function public.task_marking(uuid) to authenticated;
