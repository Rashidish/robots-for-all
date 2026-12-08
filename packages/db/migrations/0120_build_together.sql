-- Build together rooms (docs/specs/build-together.md BT-A, ADR-0024). A room belongs to one circle
-- that already exists: a class (a school or club class, or a family group's class), a competition
-- team, or the staff of one organisation (teachers planning together). The rooms service
-- (apps/rooms) asks room_join with the person's own session on every join, so the database decides
-- who may be in which room. Nothing a room holds is stored here: room_log keeps counts and times
-- only (BT-21), and the people who opened or were invited to a room are forgotten when it closes.
--
-- Switches: Build together is off for the platform until an owner switches it on (room_settings);
-- an organisation's admin, a class's teacher and a child's parent or guardian can switch it off for
-- their organisation, class or child (BT-5, BT-22). Every switch is checked on every join.
--
-- Safeguarding (CLAUDE.md §7, BT-14): no private one-to-one between an adult and a child who isn't
-- theirs. room_join reports each person's kind and whose guardian they are, and the rooms service
-- keeps an adult who isn't a child's guardian out of a room with only that child in it.

create table public.room_settings (
  id int primary key default 1 check (id = 1),
  build_together boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.room_settings (id) values (1);
alter table public.room_settings enable row level security;
revoke all on public.room_settings from public, anon, authenticated;

alter table public.organisations add column build_together_off boolean not null default false;
alter table public.classes add column build_together_off boolean not null default false;
alter table public.learners add column build_together_off boolean not null default false;

create table public.room_log (
  id uuid primary key default gen_random_uuid(),
  circle_kind text not null check (circle_kind in ('class', 'team', 'staff')),
  circle_id uuid not null,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  class_id uuid references public.classes (id) on delete cascade,
  -- Who opened it, while it is open (for "Thandi is building: Join"); cleared when it closes.
  opened_by_learner uuid references public.learners (id) on delete set null,
  opened_by_user uuid references auth.users (id) on delete set null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  peak_members int not null default 1 check (peak_members between 0 and 5),
  member_minutes int not null default 0 check (member_minutes >= 0),
  reports int not null default 0 check (reports >= 0),
  voice_minutes int not null default 0 check (voice_minutes >= 0)
);
create index room_log_open on public.room_log (circle_id) where closed_at is null;
create index room_log_org on public.room_log (organisation_id, opened_at);
alter table public.room_log enable row level security;
revoke all on public.room_log from public, anon, authenticated;

-- Who was invited to an open room; deleted when it closes.
create table public.room_invites (
  room_id uuid not null references public.room_log (id) on delete cascade,
  learner_id uuid references public.learners (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  check ((learner_id is null) <> (user_id is null))
);
create unique index room_invites_one on public.room_invites
  (room_id, coalesce(learner_id, user_id));
alter table public.room_invites enable row level security;
revoke all on public.room_invites from public, anon, authenticated;

/** Is Build together on for the platform? (Anyone; false if the row is ever missing.) */
create function public.build_together_on() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select build_together from public.room_settings where id = 1), false)
$$;
revoke all on function public.build_together_on() from public;
grant execute on function public.build_together_on() to anon, authenticated, service_role;

/**
 * A circle's organisation and class, or no row if there is no such circle.
 * class: a class; team: a competition team (its class); staff: an organisation.
 */
create function public.room_circle(p_kind text, p_circle uuid)
returns table (organisation_id uuid, class_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select c.organisation_id, c.id from public.classes c
   where p_kind = 'class' and c.id = p_circle
  union all
  select c.organisation_id, c.id from public.competition_teams t
    join public.classes c on c.id = t.class_id
   where p_kind = 'team' and t.id = p_circle
  union all
  select o.id, null::uuid from public.organisations o
   where p_kind = 'staff' and o.id = p_circle and o.kind::text <> 'family'
$$;
revoke all on function public.room_circle(text, uuid) from public, anon, authenticated;

/** The learners in a circle (none for a staff circle). */
create function public.room_circle_learners(p_kind text, p_circle uuid)
returns table (learner_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select cl.learner_id from public.class_learners cl
   where p_kind = 'class' and cl.class_id = p_circle
  union
  select m.learner_id from public.competition_team_members m
   where p_kind = 'team' and m.team_id = p_circle
$$;
revoke all on function public.room_circle_learners(text, uuid) from public, anon, authenticated;

/**
 * The adults in a circle: a class's teachers and coaches (for a family group, its parents and
 * guardians); for a team, its class's; for a staff circle, the organisation's staff.
 */
create function public.room_circle_adults(p_kind text, p_circle uuid)
returns table (user_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select s.user_id from public.room_circle(p_kind, p_circle) rc
    join public.class_staff s on s.class_id = rc.class_id
   where p_kind in ('class', 'team')
  union
  select s.user_id from public.room_circle(p_kind, p_circle) rc
    join public.organisations o on o.id = rc.organisation_id and o.kind::text = 'family'
    join public.organisation_staff s on s.organisation_id = o.id
   where p_kind in ('class', 'team')
  union
  select s.user_id from public.organisation_staff s
   where p_kind = 'staff' and s.organisation_id = p_circle
$$;
revoke all on function public.room_circle_adults(text, uuid) from public, anon, authenticated;

/**
 * Join a room, or open one with p_room null (BT-1, BT-5). Asked by the rooms service with the
 * person's own session on every join. Refused unless Build together is on for the platform, the
 * organisation, the class and (for a learner) the child, and the person is in the circle. The
 * reply is what the room needs: who (a nickname, or a staff member's first name), their kind, the
 * learners in the room's circle they are guardian of, and the room.
 */
create function public.room_join(p_kind text, p_circle uuid, p_room uuid default null)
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

/** Invite members of the room's circle (BT-2). Only someone in the circle may invite. */
create function public.room_invite(p_room uuid, p_learners uuid[], p_users uuid[])
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.room_log;
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_count int;
begin
  select * into r from public.room_log where id = p_room and closed_at is null;
  if r.id is null then
    raise exception 'this room has closed' using errcode = '22023';
  end if;
  if not ((v_learner is not null and exists (select 1 from public.room_circle_learners(r.circle_kind, r.circle_id)
              where learner_id = v_learner))
          or (v_adult is not null and exists (select 1 from public.room_circle_adults(r.circle_kind, r.circle_id)
              where user_id = v_adult))) then
    raise exception 'not in this group' using errcode = '42501';
  end if;
  if cardinality(coalesce(p_learners, '{}')) + cardinality(coalesce(p_users, '{}')) > 5 then
    raise exception 'a room has at most 4 members and a teacher' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(p_learners, '{}')) x
              where x not in (select learner_id from public.room_circle_learners(r.circle_kind, r.circle_id)))
     or exists (select 1 from unnest(coalesce(p_users, '{}')) x
              where x not in (select user_id from public.room_circle_adults(r.circle_kind, r.circle_id))) then
    raise exception 'everyone invited must be in the same group' using errcode = '42501';
  end if;
  insert into public.room_invites (room_id, learner_id)
    select p_room, x from unnest(coalesce(p_learners, '{}')) x on conflict do nothing;
  insert into public.room_invites (room_id, user_id)
    select p_room, x from unnest(coalesce(p_users, '{}')) x on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;
revoke all on function public.room_invite(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.room_invite(uuid, uuid[], uuid[]) to authenticated;

/**
 * Open rooms the caller is invited to, or (for a teacher or a parent in the circle) any open room
 * in their circles, with who opened it, for "Join" (BT-2, BT-5). Rooms last at most 2 hours.
 */
create function public.my_rooms()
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
     and (exists (select 1 from public.room_invites i where i.room_id = r.id
                   and (i.learner_id = public.current_learner() or i.user_id = public.current_adult()))
          or exists (select 1 from public.room_circle_adults(r.circle_kind, r.circle_id) ad
                      where ad.user_id = public.current_adult()))
   order by r.opened_at desc
$$;
revoke all on function public.my_rooms() from public, anon;
grant execute on function public.my_rooms() to authenticated;

/**
 * The rooms service closes a room: counts and times only are kept, the opener and the invitations
 * are forgotten (BT-4, BT-21).
 */
create function public.room_closed(p_room uuid, p_peak int, p_member_minutes int, p_reports int)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.room_log
     set closed_at = coalesce(closed_at, now()),
         peak_members = greatest(peak_members, least(greatest(coalesce(p_peak, 0), 0), 5)),
         member_minutes = member_minutes + greatest(coalesce(p_member_minutes, 0), 0),
         reports = reports + greatest(coalesce(p_reports, 0), 0),
         opened_by_learner = null,
         opened_by_user = null
   where id = p_room;
  delete from public.room_invites where room_id = p_room;
end
$$;
revoke all on function public.room_closed(uuid, int, int, int) from public, anon, authenticated;
grant execute on function public.room_closed(uuid, int, int, int) to service_role;

/** Rooms left open past their 2 hours (a service that stopped): closed by the daily job. */
create function public.close_stale_rooms() returns int
language plpgsql security definer
set search_path = ''
as $$
declare v_count int;
begin
  with stale as (
    update public.room_log
       set closed_at = opened_at + interval '2 hours', opened_by_learner = null, opened_by_user = null
     where closed_at is null and opened_at < now() - interval '2 hours'
    returning id
  )
  select count(*) into v_count from stale;
  delete from public.room_invites i using public.room_log r
   where r.id = i.room_id and r.closed_at is not null;
  return v_count;
end
$$;
revoke all on function public.close_stale_rooms() from public, anon, authenticated;
grant execute on function public.close_stale_rooms() to service_role;

-- --- Switches (BT-5, BT-22) -------------------------------------------------------------------

/** The platform switch (owners and super admins). Audited. */
create function public.set_build_together(p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before boolean := public.build_together_on();
begin
  if not public.has_role('owner') then
    raise exception 'only an owner or super admin switches Build together' using errcode = '42501';
  end if;
  update public.room_settings set build_together = p_on, updated_at = now(), updated_by = auth.uid()
   where id = 1;
  perform public.write_audit('rooms.switch', 'build_together', jsonb_build_object('on', v_before),
    jsonb_build_object('on', p_on), null);
end
$$;
revoke all on function public.set_build_together(boolean) from public, anon;
grant execute on function public.set_build_together(boolean) to authenticated;

/**
 * Switch Build together off (or back on) for an organisation (its admin), a class (its teachers
 * and coaches) or a child (their parent or guardian). Off works at once: the next join is refused.
 */
create function public.set_build_together_off(p_kind text, p_id uuid, p_off boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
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
    update public.classes set build_together_off = p_off where id = p_id;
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
revoke all on function public.set_build_together_off(text, uuid, boolean) from public, anon;
grant execute on function public.set_build_together_off(text, uuid, boolean) to authenticated;
