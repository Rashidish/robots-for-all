-- Foundations FO-c3 (spec docs/specs/foundations.md FO-7, FO-12, FO-13): foundation lessons in
-- programmes, and learners finishing them.
--
-- Our lessons count as done when the learner sends an answer sheet (sheet_records, M5). Foundation
-- lessons have no answer sheets yet, so the learner says they finished it on the lesson's page:
-- one row per learner and lesson, nothing more. The learner's programme (0163) now also gives a
-- foundation lesson's title, when it is published and the learner may open it, and counts it as
-- done from these rows. Behind the foundations switch, as before.

create table public.foundation_lessons_done (
  learner_id uuid not null references public.learners (id) on delete cascade,
  lesson_id text not null references public.foundation_lessons (id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (learner_id, lesson_id)
);
alter table public.foundation_lessons_done enable row level security;
revoke all on public.foundation_lessons_done from public, anon, authenticated;

/** The signed-in learner finished a foundation lesson they may open (FO-7). */
create function public.finish_foundation_lesson(p_lesson text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if public.current_learner() is null then
    raise exception 'only a learner finishes a lesson' using errcode = '42501';
  end if;
  if not exists (select 1 from public.foundation_lesson_for_me(p_lesson)) then
    raise exception 'no such lesson' using errcode = 'P0002';
  end if;
  insert into public.foundation_lessons_done (learner_id, lesson_id)
  values (public.current_learner(), p_lesson)
  on conflict do nothing;
end
$$;
revoke all on function public.finish_foundation_lesson(text) from public, anon;
grant execute on function public.finish_foundation_lesson(text) to authenticated;

drop function public.my_foundation_programme();
create function public.my_foundation_programme()
returns table (foundation text, logo text, colour text, programme text, pacing text,
  step smallint, lesson_id text, slot smallint, done boolean, title text)
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select c.id as class_id, o.id as org, o.name as foundation,
           public.class_programme(c.id) as programme_id
      from public.class_learners cl
      join public.classes c on c.id = cl.class_id
      join public.organisations o on o.id = c.organisation_id
     where cl.learner_id = public.current_learner()
       and o.kind::text = 'foundation' and o.verified_at is not null
       and public.legal_switch_on('foundations')
     order by cl.joined_at desc
     limit 1
  )
  select m.foundation, b.logo, b.colour, p.name, p.pacing, l.position, l.lesson_id, l.slot,
         exists (select 1 from public.sheet_records r
                  where r.learner_id = public.current_learner() and r.lesson_id = l.lesson_id)
         or exists (select 1 from public.foundation_lessons_done d
                     where d.learner_id = public.current_learner() and d.lesson_id = l.lesson_id),
         fl.title
    from mine m
    join public.foundation_programmes p on p.id = m.programme_id
    join public.foundation_programme_lessons l on l.programme_id = p.id
    left join public.foundation_branding b on b.organisation_id = m.org
    -- The foundation's own lesson: only a published one of this foundation.
    left join public.foundation_lessons fl
      on fl.id = l.lesson_id and fl.organisation_id = m.org and fl.status = 'published'
   order by l.position
$$;
revoke all on function public.my_foundation_programme() from public, anon;
grant execute on function public.my_foundation_programme() to authenticated;
