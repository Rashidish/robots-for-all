-- Electronics step E-6 (docs/specs/electronics.md EL-10, EL-11): a teacher can mark Microcontroller
-- basics (p2-mcu-01) as "taught on paper" for chosen learners or the whole class, so the "Do
-- Microcontroller basics first" note goes away for them. A teacher's record about their own class,
-- like a sheet check: no free text and no new personal data (spec §8). Only p2-mcu-01 for now.

create table public.taught_on_paper (
  class_id uuid not null references public.classes (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  lesson_id text not null check (lesson_id = 'p2-mcu-01'),
  marked_by uuid references auth.users (id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (class_id, learner_id, lesson_id)
);
create index taught_on_paper_learner on public.taught_on_paper (learner_id, lesson_id);

alter table public.taught_on_paper enable row level security;
revoke all on public.taught_on_paper from anon, authenticated;
-- The learner, their guardians, and the class's teachers (with the learner's record consent).
create policy who_may on public.taught_on_paper for select to authenticated
  using (learner_id = public.current_learner() or public.is_guardian(learner_id)
    or (public.is_class_staff(class_id) and public.staff_sees_learner(learner_id)));
grant select on public.taught_on_paper to authenticated;

/**
 * Marks a lesson taught on paper for chosen learners in the teacher's class, or (p_learners null)
 * for every learner in it now whose consents allow records. Returns how many were marked.
 */
create function public.mark_taught_on_paper(p_class uuid, p_learners uuid[], p_lesson text)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_count int;
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher or coach can mark lessons' using errcode = '42501';
  end if;
  if p_lesson <> 'p2-mcu-01' then
    raise exception 'only Microcontroller basics (p2-mcu-01) can be marked taught on paper' using errcode = '22023';
  end if;
  if p_learners is not null and exists (
    select 1 from unnest(p_learners) as l(id)
    where not exists (select 1 from public.class_learners cl
                       where cl.class_id = p_class and cl.learner_id = l.id)
  ) then
    raise exception 'that learner is not in this class' using errcode = '42501';
  end if;
  insert into public.taught_on_paper (class_id, learner_id, lesson_id, marked_by)
  select p_class, cl.learner_id, p_lesson, v_user
    from public.class_learners cl
   where cl.class_id = p_class
     and (p_learners is null or cl.learner_id = any (p_learners))
     and public.staff_sees_learner(cl.learner_id)
  on conflict (class_id, learner_id, lesson_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;
revoke all on function public.mark_taught_on_paper(uuid, uuid[], text) from public, anon;
grant execute on function public.mark_taught_on_paper(uuid, uuid[], text) to authenticated;

/** Takes a "taught on paper" mark back, for one learner in the teacher's class. */
create function public.unmark_taught_on_paper(p_class uuid, p_learner uuid, p_lesson text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher or coach can mark lessons' using errcode = '42501';
  end if;
  delete from public.taught_on_paper
   where class_id = p_class and learner_id = p_learner and lesson_id = p_lesson;
end
$$;
revoke all on function public.unmark_taught_on_paper(uuid, uuid, text) from public, anon;
grant execute on function public.unmark_taught_on_paper(uuid, uuid, text) to authenticated;

/**
 * For the signed-in learner: has Microcontroller basics been done? True when a teacher marked it
 * taught on paper, or the learner recorded its sheet with every "I can" a Yes and built and working
 * (and no teacher revoked it). Says nothing about anyone else.
 */
create function public.my_basics_done() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.current_learner() is not null and (
    exists (select 1 from public.taught_on_paper
             where learner_id = public.current_learner() and lesson_id = 'p2-mcu-01')
    or exists (select 1 from public.sheet_records
                where learner_id = public.current_learner() and lesson_id = 'p2-mcu-01'
                  and revoked_at is null and built_working and false <> all (i_can))
  )
$$;
revoke all on function public.my_basics_done() from public, anon;
grant execute on function public.my_basics_done() to authenticated;
