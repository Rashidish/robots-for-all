-- Nuggets NG-e2a (docs/specs/nuggets.md NG-36, NG-37): what the parent's and the learner's pages
-- read to show a wall name and the parent's switch. Public class. Migration 0540 made the names,
-- the switch and the setters; this adds the two readers.
--   * my_children_nuggets_wall: the signed-in parent's children with their wall name and whether
--     the parent hid them, only for children whose wall of fame is on (module nuggets_wall).
--   * my_nuggets_wall: the signed-in learner's own wall name and whether the wall is on for them.

/** The parent's children, their wall names and the parent's switch (NG-36, NG-37). */
create function public.my_children_nuggets_wall() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'learner', l.id, 'nickname', l.nickname,
           'adjective', l.wall_adjective, 'animal', l.wall_animal, 'number', l.wall_number,
           'hidden', l.nuggets_wall_hidden)
           order by l.nickname, l.id), '[]'::jsonb)
    from public.learner_guardians g
    join public.learners l on l.id = g.learner_id
   where g.user_id = public.current_adult()
     and public.module_on_for_learner('nuggets_wall', l.id)
$$;
revoke all on function public.my_children_nuggets_wall() from public, anon;
grant execute on function public.my_children_nuggets_wall() to authenticated;

/** The signed-in learner's own wall name, or null when the wall is off for them (NG-36). */
create function public.my_nuggets_wall() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('adjective', l.wall_adjective, 'animal', l.wall_animal,
           'number', l.wall_number, 'hidden', l.nuggets_wall_hidden)
    from public.learners l
   where l.id = public.current_learner()
     and public.module_on_for_learner('nuggets_wall', l.id)
$$;
revoke all on function public.my_nuggets_wall() from public, anon;
grant execute on function public.my_nuggets_wall() to authenticated;
