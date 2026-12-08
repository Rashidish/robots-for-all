-- Build together screens and switches (docs/specs/build-together.md BT-5, BT-A3a). The teacher sees
-- a class's open rooms (who opened each and when) and can join any of them from the code editor;
-- the switches from 0120 (organisation, class, child) can be read by the people who set them; and
-- the rooms service asks room_check every 20 seconds, so a switch turned off ends the rooms already
-- open: the whole room when the platform, the organisation or the class is off, or only the
-- switched-off child.

-- A parent or guardian reads their child's switch (rows are already limited to their children).
grant select (build_together_off) on public.learners to authenticated;

/** A class's open rooms, for its teachers and coaches (BT-5): who opened each, and when. */
create function public.class_rooms(p_class uuid)
returns table (room uuid, circle_kind text, circle_id uuid, opened_by text, opened_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher or coach can see its rooms' using errcode = '42501';
  end if;
  return query
    select r.id, r.circle_kind, r.circle_id,
        coalesce(l.nickname, split_part(btrim(a.display_name), ' ', 1), '?'),
        r.opened_at
      from public.room_log r
      left join public.learners l on l.id = r.opened_by_learner
      left join public.adults a on a.user_id = r.opened_by_user
     where r.class_id = p_class
       and r.closed_at is null
       and r.opened_at > now() - interval '2 hours'
     order by r.opened_at desc;
end
$$;
revoke all on function public.class_rooms(uuid) from public, anon;
grant execute on function public.class_rooms(uuid) to authenticated;

/**
 * The rooms service checks an open room every 20 seconds (BT-5, BT-22: "off works at once"):
 * open is false when Build together is off for the platform, the organisation or the class, or the
 * room has closed; off lists the learners in the room whose parent switched it off.
 */
create function public.room_check(p_room uuid, p_learners uuid[])
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'open',
      public.build_together_on()
      and exists (
        select 1 from public.room_log r
          join public.organisations o on o.id = r.organisation_id
          left join public.classes c on c.id = r.class_id
         where r.id = p_room and r.closed_at is null
           and not o.build_together_off and not coalesce(c.build_together_off, false)),
    'off',
      coalesce((select jsonb_agg(l.id) from public.learners l
                 where l.id = any (coalesce(p_learners, '{}')) and l.build_together_off), '[]'::jsonb)
  )
$$;
revoke all on function public.room_check(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.room_check(uuid, uuid[]) to service_role;
