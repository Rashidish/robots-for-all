-- Modules MOD-d1 (docs/specs/modules.md §5.3, MOD-10 to MOD-13): modules inside the organisation.
-- An organisation's admin can switch a module off (and back on) for one of its centres, classes
-- or teachers: they narrow what we granted, never widen it. Teachers can switch a module off for
-- their own class (and back on, if they were the ones who switched it off) unless the admin has
-- taken that away for the module. A module we haven't granted shows as Not included, and the
-- admin can ask for it; owners answer in the back office. Nothing is deleted.

create table public.module_unit_settings (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  module text not null references public.modules (id) on delete cascade,
  unit_kind text not null check (unit_kind in ('centre', 'class', 'teacher')),
  unit_id uuid not null,
  by_teacher boolean not null default false,
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (organisation_id, module, unit_kind, unit_id)
);
alter table public.module_unit_settings enable row level security;
revoke all on public.module_unit_settings from public, anon, authenticated;

/** Which modules teachers may not switch off for their own class (MOD-13; allowed unless listed). */
create table public.module_teacher_rules (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  module text not null references public.modules (id) on delete cascade,
  primary key (organisation_id, module)
);
alter table public.module_teacher_rules enable row level security;
revoke all on public.module_teacher_rules from public, anon, authenticated;

/** An organisation's admin asking for a module we haven't granted (MOD-12). */
create table public.module_requests (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  module text not null references public.modules (id) on delete cascade,
  note text check (note is null or char_length(note) <= 300),
  asked_by uuid references auth.users (id) on delete set null,
  asked_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'granted', 'declined')),
  answer text check (answer is null or char_length(answer) <= 300),
  answered_by uuid references auth.users (id) on delete set null,
  answered_at timestamptz
);
create unique index module_requests_one_open on public.module_requests (organisation_id, module)
  where status = 'open';
alter table public.module_requests enable row level security;
revoke all on public.module_requests from public, anon, authenticated;

/** Is the module switched off inside the organisation for this class (or its centre) or adult? */
create function public.module_unit_off(p_module text, p_org uuid, p_class uuid, p_adult uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_org is not null and exists (
    select 1 from public.module_unit_settings u
     where u.organisation_id = p_org and u.module = p_module
       and ((u.unit_kind = 'class' and u.unit_id = p_class)
            or (u.unit_kind = 'centre'
                and u.unit_id = (select c.centre_id from public.classes c where c.id = p_class))
            or (u.unit_kind = 'teacher' and u.unit_id = p_adult)))
$$;

/** The module for one class of the organisation (null class: the organisation as a whole). */
create function public.module_on_at(p_module text, p_org uuid, p_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.module_on(p_module, p_org)
     and not public.module_unit_off(p_module, p_org, p_class, null)
$$;
revoke all on function public.module_unit_off(text, uuid, uuid, uuid),
  public.module_on_at(text, uuid, uuid) from public, anon, authenticated;

-- A learner: every class they are in must have it; an adult: any organisation where it is on
-- and not switched off for them as a teacher.
create or replace function public.module_on_for_learner(p_module text, p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.class_learners cl where cl.learner_id = p_learner)
      then not exists (
        select 1 from public.class_learners cl join public.classes c on c.id = cl.class_id
         where cl.learner_id = p_learner
           and not public.module_on_at(p_module, c.organisation_id, c.id))
    else public.module_on(p_module, null)
  end
$$;

create or replace function public.module_on_for_adult(p_module text, p_adult uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  with orgs as (
    select s.organisation_id as id from public.organisation_staff s where s.user_id = p_adult
    union
    select c.organisation_id from public.class_staff cs join public.classes c on c.id = cs.class_id
     where cs.user_id = p_adult
  )
  select case
    when exists (select 1 from orgs)
      then exists (select 1 from orgs where public.module_on(p_module, orgs.id)
                     and not public.module_unit_off(p_module, orgs.id, null, p_adult))
    else public.module_on(p_module, null)
  end
$$;

-- Services with a class: the class and its centre count too (copied from 0180 to 0182, only
-- the module check changes).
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
     and public.module_on_at('build_together', r.organisation_id, r.class_id)
     and (exists (select 1 from public.room_invites i where i.room_id = r.id
                   and (i.learner_id = public.current_learner() or i.user_id = public.current_adult()))
          or exists (select 1 from public.room_circle_adults(r.circle_kind, r.circle_id) ad
                      where ad.user_id = public.current_adult()))
   order by r.opened_at desc
$$;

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
   order by 1, 3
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
           and public.module_on_at('build_together', r.organisation_id, r.class_id)),
    'off',
      coalesce((select jsonb_agg(l.id) from public.learners l
                 where l.id = any (coalesce(p_learners, '{}')) and l.build_together_off), '[]'::jsonb)
  )
$$;

create or replace function public.submissions_module_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid;
  v_org uuid;
begin
  if new.allocation_id is not null then return new; end if;
  if new.class_id is not null then
    select c.organisation_id into v_org from public.classes c where c.id = new.class_id;
    if not public.module_on_at('submissions', v_org, new.class_id) then
      raise exception 'Handing in work is not switched on for this school';
    end if;
    return new;
  end if;
  foreach v_learner in array new.learner_ids loop
    if not public.module_on_for_learner('submissions', v_learner) then
      raise exception 'Handing in work is not switched on for your school';
    end if;
  end loop;
  return new;
end
$$;

create or replace function public.home_due(p_now timestamptz default now())
returns table (
  week text, user_id uuid, learner_id uuid, grade int, language text, class_id uuid, class_language text,
  lesson text, off boolean, recent_lesson text, last_lesson text
)
language sql stable security definer
set search_path = ''
as $$
  select public.home_week(p_now), g.user_id, l.id, l.grade, l.language, c.id, c.language,
         w.lesson_id,
         coalesce(w.off, false) or coalesce(o.home_questions_off, false)
           or not public.module_on_at('parent_engagement', c.organisation_id, c.id),
         case when c.id is not null then public.class_recent_lesson(c.id, p_now - interval '7 days') end,
         case when c.id is not null then public.class_recent_lesson(c.id) end
    from public.learner_guardians g
    join public.learners l on l.id = g.learner_id
    left join public.parent_settings s on s.user_id = g.user_id
    left join lateral (
      select cc.* from public.class_learners cl
        join public.classes cc on cc.id = cl.class_id
       where cl.learner_id = l.id and not public.is_family_class(cc.id)
       order by cl.joined_at desc limit 1) c on true
    left join public.organisations o on o.id = c.organisation_id
    left join public.class_home_weeks w on w.class_id = c.id and w.week = public.home_week(p_now)
   where coalesce(s.send_day, 6) = extract(isodow from (p_now at time zone 'Africa/Johannesburg'))
     and not exists (select 1 from public.parent_messages m where m.user_id = g.user_id
                       and m.kind = 'question' and m.week = public.home_week(p_now))
   order by g.user_id, g.added_at
$$;

-- The person's module list (MOD-16, MOD-17) also says when their class (or its centre) or they
-- as a teacher have a module switched off inside the organisation; it reads as the organisation's
-- own choice.
create or replace function public.my_modules()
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
  ), learning_in as (
    select c.id as class_id, c.organisation_id from public.class_learners cl
      join public.classes c on c.id = cl.class_id
     where cl.learner_id = public.current_learner()
    union
    select c.id, c.organisation_id from public.learner_guardians g
      join public.class_learners cl on cl.learner_id = g.learner_id
      join public.classes c on c.id = cl.class_id
     where g.user_id = public.current_adult()
  ), rows as (
    select x.id, x.name, m.id as module, w.why
      from orgs x cross join public.modules m
      cross join lateral (select public.module_stopped_by(m.id, x.id) as why) w
     where w.why is not null
    union
    select o.id, o.name, m.id, 'organisation'
      from learning_in k join public.organisations o on o.id = k.organisation_id
      cross join public.modules m
     where public.module_on(m.id, o.id) and public.module_unit_off(m.id, o.id, k.class_id, null)
    union
    select o.id, o.name, u.module, 'organisation'
      from public.module_unit_settings u join public.organisations o on o.id = u.organisation_id
     where u.unit_kind = 'teacher' and u.unit_id = public.current_adult()
       and public.module_on(u.module, o.id)
  )
  select r.id, r.name, r.module, r.why from rows r
   order by r.name nulls first, r.module
$$;

-- --- The organisation's admin (MOD-10 to MOD-12) -------------------------------------------------

create function public.module_admin_check(p_org uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin manages its modules' using errcode = '42501';
  end if;
end
$$;
revoke all on function public.module_admin_check(uuid) from public, anon, authenticated;

/**
 * The organisation's modules for its admin: whether we granted each (and if not, what stops it),
 * where inside the organisation it is switched off, whether teachers may switch it off for their
 * class, and the latest request for it.
 */
create function public.org_modules(p_org uuid)
returns table (id text, grp text, kind text, granted boolean, stopped_by text,
  teachers_may boolean, units jsonb, request text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.module_admin_check(p_org);
  return query
    select m.id, m.grp, m.kind, w.why is null, w.why,
           not exists (select 1 from public.module_teacher_rules r
                        where r.organisation_id = p_org and r.module = m.id),
           coalesce((select jsonb_agg(jsonb_build_object('kind', u.unit_kind, 'id', u.unit_id,
                       'by_teacher', u.by_teacher) order by u.unit_kind, u.set_at)
                       from public.module_unit_settings u
                      where u.organisation_id = p_org and u.module = m.id), '[]'::jsonb),
           (select q.status from public.module_requests q
             where q.organisation_id = p_org and q.module = m.id
             order by q.asked_at desc limit 1)
      from public.modules m
      cross join lateral (select public.module_stopped_by(m.id, p_org) as why) w
     order by array_position(array['learning', 'teaching', 'ai', 'together', 'competitions',
       'families', 'parts', 'foundations', 'reports'], m.grp), m.id;
end
$$;

/** What the admin can switch a module off for: its centres, classes and teachers. */
create function public.org_module_units(p_org uuid)
returns table (unit_kind text, id uuid, name text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.module_admin_check(p_org);
  return query
    select * from (
      select 'centre'::text, f.id, f.name from public.foundation_centres f
       where f.organisation_id = p_org
      union all
      select 'class', c.id, c.name from public.classes c where c.organisation_id = p_org
      union all
      select 'teacher', a.user_id, coalesce(nullif(btrim(a.display_name), ''), '?')
        from public.adults a
       where a.user_id in (
         select s.user_id from public.organisation_staff s where s.organisation_id = p_org
         union
         select cs.user_id from public.class_staff cs join public.classes c on c.id = cs.class_id
          where c.organisation_id = p_org)
    ) x order by 1, 3;
end
$$;

/** Switch a module off (or back on) for one centre, class or teacher (MOD-11). */
create function public.set_module_unit(p_org uuid, p_module text, p_kind text, p_unit uuid,
  p_off boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.module_admin_check(p_org);
  if not exists (select 1 from public.modules where id = p_module) then
    raise exception 'no such module' using errcode = '22023';
  end if;
  if not exists (select 1 from public.org_module_units(p_org) u
                  where u.unit_kind = p_kind and u.id = p_unit) then
    raise exception 'not part of this organisation' using errcode = '22023';
  end if;
  if p_off then
    insert into public.module_unit_settings (organisation_id, module, unit_kind, unit_id, set_by)
    values (p_org, p_module, p_kind, p_unit, public.current_adult())
    on conflict (organisation_id, module, unit_kind, unit_id) do update
      set by_teacher = false, set_by = excluded.set_by, set_at = now();
  else
    delete from public.module_unit_settings
     where organisation_id = p_org and module = p_module and unit_kind = p_kind and unit_id = p_unit;
  end if;
  perform public.write_audit('modules.unit', 'organisation:' || p_org || ':' || p_module,
    null, jsonb_build_object('unit', p_kind || ':' || p_unit, 'off', p_off), null);
end
$$;

/** Let teachers switch the module off for their own class, or take that away (MOD-13). */
create function public.set_module_teacher_rule(p_org uuid, p_module text, p_teachers_may boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.module_admin_check(p_org);
  if p_teachers_may then
    delete from public.module_teacher_rules where organisation_id = p_org and module = p_module;
  else
    insert into public.module_teacher_rules (organisation_id, module) values (p_org, p_module)
    on conflict do nothing;
  end if;
  perform public.write_audit('modules.teachers', 'organisation:' || p_org || ':' || p_module,
    null, jsonb_build_object('teachers_may', p_teachers_may), null);
end
$$;

/** Ask for a module we haven't granted (MOD-12). One open request per module. */
create function public.request_module(p_org uuid, p_module text, p_note text default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_why text;
  v_id uuid;
begin
  perform public.module_admin_check(p_org);
  if not exists (select 1 from public.modules where id = p_module) then
    raise exception 'no such module' using errcode = '22023';
  end if;
  v_why := public.module_stopped_by(p_module, p_org);
  if v_why is null then
    raise exception 'this module is already included' using errcode = '22023';
  end if;
  if v_why in ('legal', 'platform') then
    raise exception 'this module is switched off for everyone for now' using errcode = '22023';
  end if;
  if exists (select 1 from public.module_requests where organisation_id = p_org
              and module = p_module and status = 'open') then
    raise exception 'you have already asked for this module' using errcode = '23505';
  end if;
  insert into public.module_requests (organisation_id, module, note, asked_by)
  values (p_org, p_module, nullif(btrim(coalesce(p_note, '')), ''), public.current_adult())
  returning id into v_id;
  return v_id;
end
$$;

-- --- Teachers and their class (MOD-13) ------------------------------------------------------------

/** The class's modules for its teachers: on here or not, why, and whether they may switch it. */
create function public.class_modules(p_class uuid)
returns table (id text, grp text, kind text, on_here boolean, off_by text, may_switch boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select c.organisation_id into v_org from public.classes c where c.id = p_class;
  if v_org is null or not (public.is_class_staff(p_class) or public.is_org_staff(v_org, true)) then
    raise exception 'only the class''s teachers see its modules' using errcode = '42501';
  end if;
  return query
    select m.id, m.grp, m.kind, public.module_on_at(m.id, v_org, p_class),
           case
             when not public.module_on(m.id, v_org) then 'organisation'
             when exists (select 1 from public.module_unit_settings u
                           where u.organisation_id = v_org and u.module = m.id
                             and u.unit_kind = 'class' and u.unit_id = p_class and u.by_teacher)
               then 'teacher'
             when public.module_unit_off(m.id, v_org, p_class, null) then 'admin'
           end,
           public.module_on(m.id, v_org)
             and not exists (select 1 from public.module_teacher_rules r
                              where r.organisation_id = v_org and r.module = m.id)
      from public.modules m
     order by array_position(array['learning', 'teaching', 'ai', 'together', 'competitions',
       'families', 'parts', 'foundations', 'reports'], m.grp), m.id;
end
$$;

/** A teacher switches a module off for their own class, or back on if they switched it off. */
create function public.set_class_module(p_class uuid, p_module text, p_off boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select c.organisation_id into v_org from public.classes c where c.id = p_class;
  if v_org is null or not public.is_class_staff(p_class) then
    raise exception 'only the class''s teachers switch its modules' using errcode = '42501';
  end if;
  if exists (select 1 from public.module_teacher_rules r
              where r.organisation_id = v_org and r.module = p_module) then
    raise exception 'your organisation''s admin manages this module' using errcode = '42501';
  end if;
  if p_off then
    if not public.module_on(p_module, v_org) then
      raise exception 'this module is not on for your organisation' using errcode = '22023';
    end if;
    insert into public.module_unit_settings (organisation_id, module, unit_kind, unit_id,
      by_teacher, set_by)
    values (v_org, p_module, 'class', p_class, true, public.current_adult())
    on conflict (organisation_id, module, unit_kind, unit_id) do nothing;
  else
    if exists (select 1 from public.module_unit_settings u
                where u.organisation_id = v_org and u.module = p_module and u.unit_kind = 'class'
                  and u.unit_id = p_class and not u.by_teacher) then
      raise exception 'your organisation''s admin switched this off for the class'
        using errcode = '42501';
    end if;
    delete from public.module_unit_settings
     where organisation_id = v_org and module = p_module and unit_kind = 'class'
       and unit_id = p_class and by_teacher;
  end if;
  perform public.write_audit('modules.class', 'class:' || p_class || ':' || p_module,
    null, jsonb_build_object('off', p_off), null);
end
$$;

-- --- Requests in the back office (owners) --------------------------------------------------------

create function public.module_requests_for_back_office()
returns table (id uuid, organisation_id uuid, organisation text, org_kind text, module text,
  note text, asked_at timestamptz, status text, answer text, answered_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees module requests' using errcode = '42501';
  end if;
  return query
    select q.id, q.organisation_id, o.name, o.kind::text, q.module, q.note, q.asked_at, q.status,
           q.answer, q.answered_at
      from public.module_requests q join public.organisations o on o.id = q.organisation_id
     order by (q.status = 'open') desc, q.asked_at desc
     limit 200;
end
$$;

/** Grant (switching the module on for the organisation, with the answer as the reason) or decline. */
create function public.answer_module_request(p_id uuid, p_grant boolean, p_answer text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_req public.module_requests;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner answers module requests' using errcode = '42501';
  end if;
  if p_answer is null or char_length(btrim(p_answer)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  select * into v_req from public.module_requests where id = p_id for update;
  if v_req.id is null or v_req.status <> 'open' then
    raise exception 'no such open request' using errcode = '22023';
  end if;
  if p_grant then
    perform public.set_module_org_setting(v_req.organisation_id, v_req.module, 'on', p_answer);
  end if;
  update public.module_requests
     set status = case when p_grant then 'granted' else 'declined' end,
         answer = btrim(p_answer), answered_by = auth.uid(), answered_at = now()
   where id = p_id;
end
$$;

revoke all on function public.org_modules(uuid), public.org_module_units(uuid),
  public.set_module_unit(uuid, text, text, uuid, boolean),
  public.set_module_teacher_rule(uuid, text, boolean), public.request_module(uuid, text, text),
  public.class_modules(uuid), public.set_class_module(uuid, text, boolean),
  public.module_requests_for_back_office(), public.answer_module_request(uuid, boolean, text)
  from public, anon;
grant execute on function public.org_modules(uuid), public.org_module_units(uuid),
  public.set_module_unit(uuid, text, text, uuid, boolean),
  public.set_module_teacher_rule(uuid, text, boolean), public.request_module(uuid, text, text),
  public.class_modules(uuid), public.set_class_module(uuid, text, boolean),
  public.module_requests_for_back_office(), public.answer_module_request(uuid, boolean, text)
  to authenticated;
