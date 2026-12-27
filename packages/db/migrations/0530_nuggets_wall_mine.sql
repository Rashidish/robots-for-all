-- Nuggets NG-e2a (docs/specs/nuggets.md NG-31, NG-35, NG-36): what the wall page on the phone
-- needs in one call. Public class.
--   * my_nuggets_wall(): for a signed-in learner, their wall name and whether their parent hid
--     them, and the class boards they may open (their classes whose teacher lets the class see
--     the board, with the wall of fame on and the learner's class consent); for a teacher or
--     coach, the boards of the classes they teach, with who sees each (they may change it with
--     set_class_nuggets_board, migration 0529). Nobody else's details: no learner ids, no
--     nicknames.

/**
 * The caller's wall of fame: a learner's own wall name and parent's switch, and the class boards
 * the caller may open, as { learner, name, hidden, boards: [{ class, name, who, staff }] }.
 */
create function public.my_nuggets_wall() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_user uuid := auth.uid();
  v_row public.learners;
  v_boards jsonb;
begin
  if v_learner is not null then
    select * into v_row from public.learners l where l.id = v_learner;
    select coalesce(jsonb_agg(jsonb_build_object('class', c.id, 'name', c.name,
             'who', c.nuggets_board, 'staff', false) order by c.name, c.id), '[]'::jsonb)
      into v_boards
      from public.class_learners cl
      join public.classes c on c.id = cl.class_id
     where cl.learner_id = v_learner and c.nuggets_board = 'class'
       and public.has_consent(v_learner, 'class', c.id)
       and public.module_on_at('nuggets_wall', c.organisation_id, c.id);
    return jsonb_build_object(
      'learner', true,
      'name', case when v_row.wall_adjective is null then null else jsonb_build_object(
        'adjective', v_row.wall_adjective, 'animal', v_row.wall_animal,
        'number', v_row.wall_number) end,
      'hidden', coalesce(v_row.nuggets_wall_hidden, false),
      'boards', v_boards);
  end if;
  if v_user is null then
    raise exception 'sign in to see the wall of fame' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('class', c.id, 'name', c.name,
           'who', c.nuggets_board, 'staff', true) order by c.name, c.id), '[]'::jsonb)
    into v_boards
    from public.classes c
   where public.is_class_staff(c.id)
     and public.module_on_at('nuggets_wall', c.organisation_id, c.id);
  return jsonb_build_object('learner', false, 'name', null, 'hidden', false, 'boards', v_boards);
end
$$;
revoke all on function public.my_nuggets_wall() from public, anon;
grant execute on function public.my_nuggets_wall() to authenticated;
