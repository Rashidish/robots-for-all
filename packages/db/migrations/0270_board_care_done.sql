-- Board care first (docs/specs/board-care.md BC-3, step BC-a2): coding, lab and hardware lessons
-- open only after Board care (p2-care-01). It counts as done for a signed-in learner when their
-- teacher marked it done on paper for the class (taught_on_paper, now for p2-care-01 too), when they
-- recorded its answer sheet, or when they pressed "I've finished" on the lesson (board_care_done).
-- A flag and a date per learner: no free text and no new personal data.

alter table public.taught_on_paper drop constraint taught_on_paper_lesson_id_check;
alter table public.taught_on_paper
  add constraint taught_on_paper_lesson_id_check check (lesson_id in ('p2-mcu-01', 'p2-care-01'));

create or replace function public.mark_taught_on_paper(p_class uuid, p_learners uuid[], p_lesson text)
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
  if p_lesson not in ('p2-mcu-01', 'p2-care-01') then
    raise exception 'only Microcontroller basics (p2-mcu-01) or Board care (p2-care-01) can be marked taught on paper' using errcode = '22023';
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

-- The learner's own "I've finished Board care".
create table public.board_care_done (
  learner_id uuid primary key references public.learners (id) on delete cascade,
  done_at timestamptz not null default now()
);
alter table public.board_care_done enable row level security;
revoke all on public.board_care_done from anon, authenticated;
create policy who_may on public.board_care_done for select to authenticated
  using (learner_id = public.current_learner() or public.is_guardian(learner_id));
grant select on public.board_care_done to authenticated;

/** The signed-in learner finished Board care. Marking twice is harmless. */
create function public.record_my_board_care() returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
begin
  if v_learner is null then
    raise exception 'only a signed-in learner can record Board care' using errcode = '42501';
  end if;
  insert into public.board_care_done (learner_id) values (v_learner)
  on conflict (learner_id) do nothing;
end
$$;
revoke all on function public.record_my_board_care() from public, anon;
grant execute on function public.record_my_board_care() to authenticated;

/**
 * For the signed-in learner: has Board care been done? A teacher's mark, a finished answer sheet
 * (every "I can" a Yes, built and working, not revoked) or their own "I've finished".
 */
create function public.my_board_care_done() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.current_learner() is not null and (
    exists (select 1 from public.taught_on_paper
             where learner_id = public.current_learner() and lesson_id = 'p2-care-01')
    or exists (select 1 from public.board_care_done where learner_id = public.current_learner())
    or exists (select 1 from public.sheet_records
                where learner_id = public.current_learner() and lesson_id = 'p2-care-01'
                  and revoked_at is null and built_working and false <> all (i_can))
  )
$$;
revoke all on function public.my_board_care_done() from public, anon;
grant execute on function public.my_board_care_done() to authenticated;
