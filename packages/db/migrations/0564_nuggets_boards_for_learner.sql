-- Nuggets NG-e2b (docs/specs/nuggets.md NG-31): the class boards a signed-in learner may open.
-- Public class. A learner can't read the classes table (row-level security, migration 0010), so
-- the wall page asks this function which of their classes have a board they may see: a class
-- whose teacher or coach chose "the whole class" (classes.nuggets_board = 'class', migration
-- 0556), with the wall of fame switched on there and the class's consent given. The board itself
-- still comes from nuggets_class_board, which checks all of this again.

create function public.my_nuggets_boards()
returns table (class_id uuid, class_name text)
language plpgsql stable security definer
set search_path = ''
as $$
declare v uuid := public.current_learner();
begin
  if v is null or not public.module_on_for_learner('nuggets', v) then
    return;
  end if;
  return query
    select c.id, c.name
      from public.class_learners cl
      join public.classes c on c.id = cl.class_id
     where cl.learner_id = v
       and c.nuggets_board = 'class'
       and public.has_consent(v, 'class', c.id)
       and public.module_on_at('nuggets_wall', c.organisation_id, c.id)
     order by c.name
     limit 20;
end
$$;
revoke all on function public.my_nuggets_boards() from public, anon;
grant execute on function public.my_nuggets_boards() to authenticated;
