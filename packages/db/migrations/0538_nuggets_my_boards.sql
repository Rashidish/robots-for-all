-- Nuggets NG-e2a (docs/specs/nuggets.md NG-31, NG-35, NG-36): the class boards a signed-in learner
-- may open. Public class. A learner can't read their own class list (class_learners is for staff
-- and parents, migration 0010), so the wall page (/nuggets/wall/) asks this function which of
-- the learner's classes show their board to the class: the teacher chose 'class'
-- (classes.nuggets_board, migration 0537), the parent's 'class' consent is given and the
-- wall of fame is on for the class. Only the class's id and name; nothing about anyone else.

/** The signed-in learner's classes whose Nugget board they may open (NG-31). */
create function public.my_nuggets_boards()
returns table (class_id uuid, name text)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.name
    from public.class_learners cl
    join public.classes c on c.id = cl.class_id
   where cl.learner_id = public.current_learner()
     and c.nuggets_board = 'class'
     and public.has_consent(cl.learner_id, 'class', c.id)
     and public.module_on_at('nuggets_wall', c.organisation_id, c.id)
   order by c.name, c.id
$$;
revoke all on function public.my_nuggets_boards() from public, anon;
grant execute on function public.my_nuggets_boards() to authenticated;
