-- Nuggets NG-e2b (docs/specs/nuggets.md NG-31, NG-35 to NG-38): the boards a learner may open on
-- their own page. Public class. A learner can't read classes or class_learners (migration 0010),
-- so this names the learner's own classes whose teacher let the whole class see the board
-- (classes.nuggets_board = 'class', migration 0540), where the wall of fame is on and the
-- learner's parent agreed to the class. nuggets_class_board checks the same again for each.

/** The learner's classes whose wall of fame board they may see (NG-31). */
create function public.my_nuggets_boards()
returns table (class_id uuid, class_name text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
begin
  if v_learner is null then
    raise exception 'only a signed-in learner has boards to see' using errcode = '42501';
  end if;
  return query
    select c.id, c.name
      from public.class_learners cl
      join public.classes c on c.id = cl.class_id
     where cl.learner_id = v_learner
       and c.nuggets_board = 'class'
       and public.has_consent(v_learner, 'class', c.id)
       and public.module_on_at('nuggets_wall', c.organisation_id, c.id)
     order by c.name, c.id;
end
$$;
revoke all on function public.my_nuggets_boards() from public, anon;
grant execute on function public.my_nuggets_boards() to authenticated;
