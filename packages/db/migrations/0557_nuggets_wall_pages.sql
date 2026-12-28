-- Nuggets NG-e2b (docs/specs/nuggets.md NG-31, NG-35 to NG-38): what the wall of fame's pages
-- read. Public class. Builds on migration 0556 (nugget_stars, wall names, the parent's switch,
-- nuggets_class_board).
--   * my_nuggets_wall: for a signed-in learner, their own wall name and the classes whose board
--     they may see (the teacher chose 'class' and the nuggets_wall module is on there). Learners
--     can't read class_learners or classes, so the page asks this.
--   * my_children_nuggets_wall: for a parent or guardian, each child's wall name and whether the
--     parent hid them (NG-37), for the parent's page.
--   * The module nuggets_wall gets its site switch nuggets_wall (off), mirroring
--     packages/modules/src/modules.ts.

update public.modules set feature = 'nuggets_wall' where id = 'nuggets_wall';

/** The learner's wall name and the class boards they may see (NG-31, NG-36). */
create function public.my_nuggets_wall() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v uuid := public.current_learner();
  v_l public.learners;
begin
  if v is null or not public.module_on_for_learner('nuggets', v) then
    return null;
  end if;
  select * into v_l from public.learners l where l.id = v;
  return jsonb_build_object(
    'adjective', v_l.wall_adjective,
    'animal', v_l.wall_animal,
    'number', v_l.wall_number,
    'boards', coalesce((
      select jsonb_agg(jsonb_build_object('class', c.id, 'name', c.name) order by c.name)
        from public.class_learners cl
        join public.classes c on c.id = cl.class_id
       where cl.learner_id = v
         and c.nuggets_board = 'class'
         and public.module_on_at('nuggets_wall', c.organisation_id, c.id)), '[]'::jsonb));
end
$$;
revoke all on function public.my_nuggets_wall() from public, anon;
grant execute on function public.my_nuggets_wall() to authenticated;

/** Each of the parent's children: their wall name and whether the parent hid them (NG-37). */
create function public.my_children_nuggets_wall() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'learner', l.id, 'nickname', l.nickname,
           'adjective', l.wall_adjective, 'animal', l.wall_animal, 'number', l.wall_number,
           'hidden', l.nuggets_wall_hidden)
           order by l.nickname), '[]'::jsonb)
    from public.learner_guardians g
    join public.learners l on l.id = g.learner_id
   where g.user_id = public.current_adult()
     and public.module_on_for_learner('nuggets', l.id)
$$;
revoke all on function public.my_children_nuggets_wall() from public, anon;
grant execute on function public.my_children_nuggets_wall() to authenticated;
