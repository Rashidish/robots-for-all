-- Modules MOD-g4a (spec docs/specs/modules.md §5.8): the first of the §5.8 list wired. A Build
-- together room's length (build_together.room_minutes) was fixed at 2 hours; the rooms service now
-- reads it from the room ticket, so the back office can set it shorter for the platform, a kind of
-- organisation, an organisation or one class. The ceiling stays 2 hours; the floor is 15 minutes.
-- Nothing changes until someone sets a value: the default is still 120.

update public.module_limits set floor = 15 where id = 'build_together.room_minutes';

-- room_join again (from 0189), now also saying how long the room stays open.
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

-- org_module_limits again (from 0193): the room's length is offered to the organisation's admin
-- for its classes too, with no use figure (a length isn't used up).
create or replace function public.org_module_limits(p_org uuid)
returns table (limit_id text, unit text, floor bigint, org_value bigint, class_id uuid,
  class_name text, set_value bigint, value bigint, used bigint, cap bigint)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_day date := public.helper_today();
begin
  if p_org is null or not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin sees this' using errcode = '42501';
  end if;
  return query
    select l.id, l.unit, l.floor, public.module_limit_value(l.id, p_org), c.id, c.name,
           (select v.value from public.module_limit_values v
             where v.limit_id = l.id and v.level = 'unit' and v.organisation_id = p_org
               and v.unit_kind = 'class' and v.unit_id = c.id),
           x.value,
           case l.id
             when 'ai_helper.questions_per_learner_class_day' then
               coalesce((select u.asked from public.helper_class_usage u
                          where u.class_id = c.id and u.day = v_day), 0)::bigint
             when 'build_together.people_per_room' then
               coalesce((select max(r.peak_members) from public.room_log r
                          where r.class_id = c.id and r.opened_at > now() - interval '7 days'),
                        0)::bigint
           end,
           case l.id
             when 'ai_helper.questions_per_learner_class_day' then
               (select count(*) from public.class_learners cl where cl.class_id = c.id) * x.value
             when 'build_together.people_per_room' then x.value
           end
      from public.module_limits l
      join public.classes c on c.organisation_id = p_org
      cross join lateral (select public.module_limit_value(l.id, p_org, 'class', c.id) as value) x
     where l.id in ('ai_helper.questions_per_learner_class_day',
                    'ai_helper_children.questions_per_child_day',
                    'build_together.people_per_room', 'build_together.learners_per_room',
                    'build_together.room_minutes')
       and 'unit' = any (l.levels)
       and public.module_on(l.module, p_org)
     order by l.id, c.name, c.id;
end
$$;
