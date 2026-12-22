-- Build together BT-D1 (build together §2a, BT-23; owner 2026-12-22): permission first. Build
-- together is off for every class, team and club group until its teacher or coach switches it on
-- for that group, existing groups too (so rooms open in them now close at the next check). In a
-- family group only a parent opens a room, or lets the child start one (the family class's switch);
-- a child may always join a room a parent opened. A parent can still switch it off for their own
-- child (BT-5), and every other off switch (platform, organisation, class, child, module) stands.
-- Staff rooms (adults of one organisation) are not a group of learners and are unchanged.

alter table public.classes add column build_together_on boolean not null default false;

/**
 * The group's own switch (BT-23): on for staff rooms (no class), for a family group's class (its
 * rooms are a parent's to open, room_join checks the child's part), and for any other class only
 * once its teacher or coach switched Build together on. Internal.
 */
create function public.room_group_on(p_org uuid, p_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_class is null
      or exists (select 1 from public.organisations o where o.id = p_org and o.kind::text = 'family')
      or coalesce((select c.build_together_on from public.classes c where c.id = p_class), false)
$$;
revoke all on function public.room_group_on(uuid, uuid) from public, anon, authenticated;

/**
 * Switch Build together on or off for an organisation (its admin), a class (its teachers and
 * coaches; in a family group, its parents: on lets the children start rooms) or a child (their
 * parent or guardian). Off works at once: the next join is refused and open rooms close at the
 * rooms service's next check. Changes to a class are audited.
 */
create or replace function public.set_build_together_off(p_kind text, p_id uuid, p_off boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before boolean;
begin
  if p_kind = 'organisation' then
    if not public.is_org_staff(p_id, true) then
      raise exception 'only the organisation''s admin can do this' using errcode = '42501';
    end if;
    update public.organisations set build_together_off = p_off where id = p_id;
  elsif p_kind = 'class' then
    if not public.is_class_staff(p_id) then
      raise exception 'only the class''s teacher or coach can do this' using errcode = '42501';
    end if;
    select build_together_on and not build_together_off into v_before
      from public.classes where id = p_id;
    -- In a family group the switch only says whether the children may start rooms: a parent's
    -- own rooms stay theirs to open (each child's own off switch stops a child altogether).
    update public.classes c
       set build_together_off = case
             when exists (select 1 from public.organisations o
                           where o.id = c.organisation_id and o.kind::text = 'family') then false
             else coalesce(p_off, true) end,
           build_together_on = not coalesce(p_off, true)
     where c.id = p_id;
    perform public.write_audit('rooms.class_switch', 'classes:' || p_id,
      jsonb_build_object('on', coalesce(v_before, false)),
      jsonb_build_object('on', not coalesce(p_off, true)), null);
  elsif p_kind = 'learner' then
    if not public.is_guardian(p_id) then
      raise exception 'only the child''s parent or guardian can do this' using errcode = '42501';
    end if;
    update public.learners set build_together_off = p_off where id = p_id;
  else
    raise exception 'unknown switch' using errcode = '22023';
  end if;
end
$$;

/** Whether Build together is switched on for a class, for its teachers, coaches and parents. */
create function public.class_build_together(p_class uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the class''s teacher, coach or parent' using errcode = '42501';
  end if;
  return (select jsonb_build_object(
            'on', c.build_together_on and not c.build_together_off,
            'family', o.kind::text = 'family')
            from public.classes c join public.organisations o on o.id = c.organisation_id
           where c.id = p_class);
end
$$;
revoke all on function public.class_build_together(uuid) from public, anon;
grant execute on function public.class_build_together(uuid) to authenticated;

create or replace function public.room_circles()
returns table (kind text, id uuid, name text)
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select 'class'::text as kind, c.id, c.name
      from public.class_learners cl join public.classes c on c.id = cl.class_id
     where cl.learner_id = public.current_learner()
    union
    select 'team', t.id, t.name
      from public.competition_team_members m join public.competition_teams t on t.id = m.team_id
     where m.learner_id = public.current_learner()
    union
    select 'class', c.id, c.name
      from public.classes c
     where exists (select 1 from public.room_circle_adults('class', c.id) a
                    where a.user_id = public.current_adult())
    union
    select 'team', t.id, t.name
      from public.competition_teams t
     where exists (select 1 from public.room_circle_adults('team', t.id) a
                    where a.user_id = public.current_adult())
    union
    select 'staff', o.id, o.name
      from public.organisation_staff s join public.organisations o on o.id = s.organisation_id
     where s.user_id = public.current_adult() and o.kind::text <> 'family'
  )
  select m.kind, m.id, m.name from mine m
    cross join lateral public.room_circle(m.kind, m.id) rc
   where public.build_together_on()
     and public.module_on_at('build_together', rc.organisation_id, rc.class_id)
     and not exists (select 1 from public.organisations o
                      where o.id = rc.organisation_id and o.build_together_off)
     and not exists (select 1 from public.classes c where c.id = rc.class_id and c.build_together_off)
     -- BT-23: a class, team or club group shows only once its teacher or coach switched it on;
     -- a family group always shows (a parent opens rooms there).
     and public.room_group_on(rc.organisation_id, rc.class_id)
   order by 1, 3
$$;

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
                     case when v_class is not null then 'class' end, v_class)
  );
end
$$;

create or replace function public.room_check(p_room uuid, p_learners uuid[])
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
           and not o.build_together_off and not coalesce(c.build_together_off, false)
           and public.module_on_at('build_together', r.organisation_id, r.class_id)
           and public.room_group_on(r.organisation_id, r.class_id)),
    'off',
      coalesce((select jsonb_agg(l.id) from public.learners l
                 where l.id = any (coalesce(p_learners, '{}')) and l.build_together_off), '[]'::jsonb)
  )
$$;
