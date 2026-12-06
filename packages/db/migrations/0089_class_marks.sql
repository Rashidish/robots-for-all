-- Term and year marks (assessment ASM-5c2, FR-C1, FR-C2): every mark saved for a class, by the
-- slot of the school's programme each task fills, so the phone works out each learner's term and
-- year marks with the same engine (packages/assess) and keeps them for offline. One row per
-- learner and task given to the class (status null while not marked yet); a learner with no task
-- given still has a row with a null slot so the list is complete. Nicknames only. For the class's
-- staff only.

create function public.class_marks(p_class uuid)
returns table (learner_id uuid, nickname text, year int, grade int, slot_id text,
  status public.mark_status, percent double precision, released boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher sees this' using errcode = '42501';
  end if;
  return query
    select l.id, l.nickname, x.year, x.grade, x.slot_id, x.status, x.percent, x.released
      from public.class_learners cl
      join public.learners l on l.id = cl.learner_id
      left join lateral (
        select p.year, p.grade, t.slot_id, m.status, m.percent::double precision as percent,
            m.released_at is not null as released
          from public.task_allocations a
          join public.assessment_tasks t on t.id = a.task_id
          join public.programmes p on p.id = t.programme_id
          left join public.task_marks m on m.allocation_id = a.id and m.learner_id = l.id
         where a.class_id = p_class and public.allocation_has(a, l.id)) x on true
     where cl.class_id = p_class
     order by l.nickname, x.year, x.slot_id;
end;
$$;
revoke all on function public.class_marks(uuid) from public, anon;
grant execute on function public.class_marks(uuid) to authenticated;
