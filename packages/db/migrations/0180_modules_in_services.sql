-- Modules MOD-c1 (docs/specs/modules.md MOD-14 to MOD-17): the services and pages use the check.
-- Build together first: joining, the circles, the open rooms and the rooms service's 20-second
-- check also ask module_on('build_together', organisation), so an organisation (or its kind, or a
-- foundation's licence) switched off has no new rooms and its open rooms end. Nothing is deleted:
-- room_log keeps its counts. Build together's own switches (platform, organisation, class, child)
-- stay as they are, inside the module (MOD-10 comes with MOD-d).
--
-- my_modules() is each person's list of modules that are off for them: for each organisation they
-- belong to (staff, a class they teach, their classes as a learner, their children's classes) and
-- for "no organisation", with the level that stops it. The site keeps it with the sign-in and uses
-- it offline (MOD-17), and words a notice from the level (MOD-16).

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
  if not public.module_on('build_together', v_org) then
    raise exception 'Build together is not switched on for this group' using errcode = '42501';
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
    'guardian_of', to_jsonb(v_guardian_of)
  );
end
$$;
revoke all on function public.room_join(text, uuid, uuid) from public, anon;
grant execute on function public.room_join(text, uuid, uuid) to authenticated;

create or replace function public.my_rooms()
returns table (room uuid, circle_kind text, circle_id uuid, opened_by text, opened_at timestamptz,
  invited boolean)
language sql stable security definer
set search_path = ''
as $$
  select r.id, r.circle_kind, r.circle_id,
      coalesce(l.nickname, split_part(btrim(a.display_name), ' ', 1), '?'),
      r.opened_at,
      exists (select 1 from public.room_invites i where i.room_id = r.id
               and (i.learner_id = public.current_learner() or i.user_id = public.current_adult()))
    from public.room_log r
    left join public.learners l on l.id = r.opened_by_learner
    left join public.adults a on a.user_id = r.opened_by_user
   where r.closed_at is null
     and r.opened_at > now() - interval '2 hours'
     and public.build_together_on()
     and public.module_on('build_together', r.organisation_id)
     and (exists (select 1 from public.room_invites i where i.room_id = r.id
                   and (i.learner_id = public.current_learner() or i.user_id = public.current_adult()))
          or exists (select 1 from public.room_circle_adults(r.circle_kind, r.circle_id) ad
                      where ad.user_id = public.current_adult()))
   order by r.opened_at desc
$$;
revoke all on function public.my_rooms() from public, anon;
grant execute on function public.my_rooms() to authenticated;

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
     and public.module_on('build_together', rc.organisation_id)
     and not exists (select 1 from public.organisations o
                      where o.id = rc.organisation_id and o.build_together_off)
     and not exists (select 1 from public.classes c where c.id = rc.class_id and c.build_together_off)
   order by 1, 3
$$;
revoke all on function public.room_circles() from public, anon;
grant execute on function public.room_circles() to authenticated;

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
           and public.module_on('build_together', r.organisation_id)),
    'off',
      coalesce((select jsonb_agg(l.id) from public.learners l
                 where l.id = any (coalesce(p_learners, '{}')) and l.build_together_off), '[]'::jsonb)
  )
$$;
revoke all on function public.room_check(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.room_check(uuid, uuid[]) to service_role;

/**
 * The modules that are off for the caller (MOD-16, MOD-17): one row per organisation they belong to
 * (null: as a person with no organisation) and module, with the level that stops it
 * (module_stopped_by). Core modules come back only when the law or the platform stops them.
 */
create function public.my_modules()
returns table (organisation_id uuid, organisation text, module text, stopped_by text)
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select s.organisation_id as id from public.organisation_staff s
     where s.user_id = public.current_adult()
    union
    select c.organisation_id from public.class_staff cs join public.classes c on c.id = cs.class_id
     where cs.user_id = public.current_adult()
    union
    select c.organisation_id from public.class_learners cl join public.classes c on c.id = cl.class_id
     where cl.learner_id = public.current_learner()
    union
    select c.organisation_id from public.learner_guardians g
      join public.class_learners cl on cl.learner_id = g.learner_id
      join public.classes c on c.id = cl.class_id
     where g.user_id = public.current_adult()
  ), orgs as (
    select o.id, o.name from public.organisations o where o.id in (select id from mine)
    union all
    select null::uuid, null::text
     where public.current_adult() is not null or public.current_learner() is not null
  )
  select x.id, x.name, m.id, w.why
    from orgs x cross join public.modules m
    cross join lateral (select public.module_stopped_by(m.id, x.id) as why) w
   where w.why is not null
   order by x.name nulls first, m.id
$$;
revoke all on function public.my_modules() from public, anon;
grant execute on function public.my_modules() to authenticated;
