-- Nuggets NG-e2b (docs/specs/nuggets.md NG-31, NG-35 to NG-38): what the wall of fame's pages
-- read. Public class. Migration 0551 keeps the stars, the wall names, the parent's switch and the
-- boards; the pages need two more reads:
--   * my_nuggets_wall: a signed-in learner's own wall name and the classes whose board they may
--     open (they belong to it, its teacher chose "the whole class", the module is on there). A
--     learner can't read class_learners, so the page can't find these itself.
--   * my_children_walls: a parent's children with their wall names and the parent's switch.

/** The signed-in learner's wall name and the class boards they may open (NG-31, NG-36). */
create function public.my_nuggets_wall() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
begin
  if v_learner is null then
    raise exception 'only a signed-in learner has a wall name' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'adjective', l.wall_adjective, 'animal', l.wall_animal, 'number', l.wall_number,
      'classes', coalesce((
        select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
          from public.class_learners cl
          join public.classes c on c.id = cl.class_id
         where cl.learner_id = v_learner
           and c.nuggets_board = 'class'
           and public.module_on_at('nuggets_wall', c.organisation_id, c.id)), '[]'::jsonb))
      from public.learners l
     where l.id = v_learner);
end
$$;
revoke all on function public.my_nuggets_wall() from public, anon;
grant execute on function public.my_nuggets_wall() to authenticated;

/** A parent's children: their wall names and whether the parent hid them (NG-36, NG-37). */
create function public.my_children_walls() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'learner', l.id, 'nickname', l.nickname, 'adjective', l.wall_adjective,
           'animal', l.wall_animal, 'number', l.wall_number, 'hidden', l.nuggets_wall_hidden)
           order by l.nickname), '[]'::jsonb)
    from public.learner_guardians g
    join public.learners l on l.id = g.learner_id
   where g.user_id = public.current_adult()
$$;
revoke all on function public.my_children_walls() from public, anon;
grant execute on function public.my_children_walls() to authenticated;
