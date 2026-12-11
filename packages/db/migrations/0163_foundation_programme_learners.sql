-- Foundations FO-b2 (spec docs/specs/foundations.md FO-7): learners follow their programme.
--
-- A learner in a foundation's class sees the programme the class follows (its own assignment,
-- otherwise its centre's; class_programme, 0162): the foundation's name and branding, the
-- programme's name, and its lessons in order with the term or week and whether the learner has
-- sent an answer sheet for it (sheet_records, M5). Facilitators' notes are not for learners.
-- Nothing shows while the foundations legal switch is off or the foundation is not verified.

create function public.my_foundation_programme()
returns table (foundation text, logo text, colour text, programme text, pacing text,
  step smallint, lesson_id text, slot smallint, done boolean)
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
    from mine m
    join public.foundation_programmes p on p.id = m.programme_id
    join public.foundation_programme_lessons l on l.programme_id = p.id
    left join public.foundation_branding b on b.organisation_id = m.org
   order by l.position
$$;
revoke all on function public.my_foundation_programme() from public, anon;
grant execute on function public.my_foundation_programme() to authenticated;
