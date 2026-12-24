-- Modules MOD-g4u, MOD-g4v and MOD-g4w (docs/specs/modules.md §5.8): three sub-switches of the
-- Build together module (build together BT-7, BT-9; migrations 0120, 0121, 0375) in the module
-- register's mirror (migration 0187), each with its site switch (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same). Each is read for the platform, a kind, the
-- organisation and the class, and each is on.
--
--   * build_together.pictures (site switch room_pictures): picture messages (BT-9). Off, the
--     room's ticket says so, the rooms service drops picture messages and the phone hides them.
--   * build_together.swap (site switch room_swap): Ask for control and Pass (BT-7). Off, whoever
--     drives keeps driving until they leave; a teacher, coach or parent can still take control,
--     so an adult can always step in.
--   * build_together.family_circles (site switch family_rooms): rooms in family groups. Off, the
--     family's circle isn't offered, room_join refuses it, and open family rooms end at the rooms
--     service's next check (room_check reads room_group_on). Nothing is deleted.

insert into public.module_subs (id, module, feature) values
  ('build_together.pictures', 'build_together', 'room_pictures'),
  ('build_together.swap', 'build_together', 'room_swap'),
  ('build_together.family_circles', 'build_together', 'family_rooms');

/**
 * The group's own switch (BT-23, migration 0375): a family group's rooms now also need the
 * family_circles sub-switch (MOD-g4w); otherwise unchanged. Internal.
 */
create or replace function public.room_group_on(p_org uuid, p_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.organisations o where o.id = p_org and o.kind::text = 'family')
      then public.module_sub_on('build_together.family_circles', p_org)
    else p_class is null
      or coalesce((select c.build_together_on from public.classes c where c.id = p_class), false)
  end
$$;
revoke all on function public.room_group_on(uuid, uuid) from public, anon, authenticated;

/** Whether Build together is on for a class (migration 0375), now with families' sub-switch. */
create or replace function public.class_build_together(p_class uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher, coach or parent' using errcode = '42501';
  end if;
  return (select jsonb_build_object(
            'on', c.build_together_on and not c.build_together_off,
            'family', o.kind::text = 'family',
            'family_rooms', o.kind::text <> 'family'
              or public.module_sub_on('build_together.family_circles', o.id))
            from public.classes c join public.organisations o on o.id = c.organisation_id
           where c.id = p_class);
end
$$;
revoke all on function public.class_build_together(uuid) from public, anon;
grant execute on function public.class_build_together(uuid) to authenticated;

/** Join or open a room (migration 0375), now with the family sub-switch and the room's features. */
create or replace function public.room_join(p_kind text, p_circle uuid, p_room uuid default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_org uuid;
  v_class uuid;
  v_room uuid := p_room;
  v_name text;
  v_avatar text := 'robot';
  v_guardian_of uuid[] := '{}';
begin
  if v_learner is null and v_adult is null then
    raise exception 'sign in to build together' using errcode = '42501';
  end if;
  if not public.build_together_on() then
    raise exception 'Build together is switched off' using errcode = '42501';
  end if;
  select rc.organisation_id, rc.class_id into v_org, v_class
    from public.room_circle(p_kind, p_circle) rc;
  if v_org is null then
    raise exception 'no such group' using errcode = '22023';
  end if;
  if v_learner is not null and p_kind = 'staff' then
    raise exception 'staff rooms are for adults' using errcode = '42501';
  end if;
  if exists (select 1 from public.organisations where id = v_org and build_together_off)
     or exists (select 1 from public.classes where id = v_class and build_together_off) then
    raise exception 'Build together is switched off for this group' using errcode = '42501';
  end if;
  -- Modules (MOD-14, MOD-16): the module itself, for the platform, the kind of organisation and
  -- the organisation. The page explains it from my_modules(), so this message is only a backstop.
  if not public.module_on_at('build_together', v_org, v_class) then
    raise exception 'Build together is not switched on for this group' using errcode = '42501';
  end if;
  -- BT-23: a class, team or club group needs its teacher or coach to switch Build together on.
  -- In a family group a parent may always open a room; a child may open one only once a parent
  -- lets them (the family class's switch), and may always join a room that is already open.
  -- MOD-g4w: family groups' rooms are a sub-switch of the module, read for the platform, the
  -- family kind and the family group; off, no room opens or is joined there.
  if exists (select 1 from public.organisations o where o.id = v_org and o.kind::text = 'family')
     and not public.module_sub_on('build_together.family_circles', v_org) then
    raise exception 'Building together in families is switched off for now' using errcode = '42501';
  end if;
  if not public.room_group_on(v_org, v_class) then
    raise exception 'Build together isn''t switched on for this group yet: ask your teacher or coach'
      using errcode = '42501';
  end if;
  if v_learner is not null and p_room is null and v_class is not null
     and exists (select 1 from public.organisations o where o.id = v_org and o.kind::text = 'family')
     and not exists (select 1 from public.classes c where c.id = v_class and c.build_together_on) then
    raise exception 'ask a parent to open a room, or to let you start one' using errcode = '42501';
  end if;

  if v_learner is not null then
    if not exists (select 1 from public.room_circle_learners(p_kind, p_circle) where learner_id = v_learner) then
      raise exception 'not in this group' using errcode = '42501';
    end if;
    if exists (select 1 from public.learners where id = v_learner and build_together_off) then
      raise exception 'Build together is switched off for you' using errcode = '42501';
    end if;
    select nickname, avatar into v_name, v_avatar from public.learners where id = v_learner;
  else
    if not exists (select 1 from public.room_circle_adults(p_kind, p_circle) where user_id = v_adult) then
      raise exception 'not in this group' using errcode = '42501';
    end if;
    select split_part(btrim(display_name), ' ', 1) into v_name from public.adults where user_id = v_adult;
    select coalesce(array_agg(g.learner_id), '{}') into v_guardian_of
      from public.learner_guardians g
      join public.room_circle_learners(p_kind, p_circle) cl on cl.learner_id = g.learner_id
     where g.user_id = v_adult;
  end if;

  if v_room is null then
    insert into public.room_log (circle_kind, circle_id, organisation_id, class_id,
        opened_by_learner, opened_by_user)
      values (p_kind, p_circle, v_org, v_class, v_learner, v_adult)
      returning id into v_room;
  elsif not exists (select 1 from public.room_log r where r.id = v_room and r.circle_kind = p_kind
                      and r.circle_id = p_circle and r.closed_at is null) then
    raise exception 'this room has closed' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'room', v_room,
    'id', coalesce(v_learner, v_adult),
    'kind', case when v_learner is not null then 'learner' else 'adult' end,
    'name', coalesce(v_name, '?'),
    'avatar', v_avatar,
    'guardian_of', to_jsonb(v_guardian_of),
    -- The room's size (MOD-f3b): the tightest of the platform, kind, organisation and class.
    'max_people', public.module_limit_value('build_together.people_per_room', v_org,
                    case when v_class is not null then 'class' end, v_class),
    'max_learners', public.module_limit_value('build_together.learners_per_room', v_org,
                      case when v_class is not null then 'class' end, v_class),
    -- How long the room stays open (MOD-g4a), read the same way; the rooms service keeps it
    -- between 15 minutes and 2 hours whatever comes back.
    'max_minutes', public.module_limit_value('build_together.room_minutes', v_org,
                     case when v_class is not null then 'class' end, v_class),
    -- MOD-g4u and MOD-g4v: picture messages and passing the driving, read the same way; the
    -- rooms service drops what is switched off, and the phone hides its buttons.
    'pictures', public.module_sub_on('build_together.pictures', v_org,
                  case when v_class is not null then 'class' end, v_class),
    'swap', public.module_sub_on('build_together.swap', v_org,
              case when v_class is not null then 'class' end, v_class)
  );
end
$$;
