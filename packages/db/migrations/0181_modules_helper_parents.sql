-- Modules MOD-c2 (docs/specs/modules.md MOD-14 to MOD-17): the AI helper and parent engagement
-- use the check. Two helpers say whether a module is on for a person across their organisations:
--   a learner: on only if on for every organisation of their classes (the stricter wins, as the
--     helper's own class switch), or, in no class, for people with no organisation;
--   an adult: on if on for any organisation they are staff of or teach a class in, or, with none,
--     for people with no organisation.
-- The helper's helper_take answers 'module_off' (before anything is counted) when ai_helper is off
-- for an adult or ai_helper_children for a learner; the page explains it in plain words. The
-- weekly question (home_due) is off for a child whose class's organisation has parent_engagement
-- off. Nothing is deleted. Live sessions have no service yet and use the check when built.

/** Is the module on for this learner (every organisation of their classes)? */
create function public.module_on_for_learner(p_module text, p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.class_learners cl where cl.learner_id = p_learner)
      then not exists (
        select 1 from public.class_learners cl join public.classes c on c.id = cl.class_id
         where cl.learner_id = p_learner and not public.module_on(p_module, c.organisation_id))
    else public.module_on(p_module, null)
  end
$$;

/** Is the module on for this adult (any organisation they work in)? */
create function public.module_on_for_adult(p_module text, p_adult uuid) returns boolean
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
      then exists (select 1 from orgs where public.module_on(p_module, orgs.id))
    else public.module_on(p_module, null)
  end
$$;
revoke all on function public.module_on_for_learner(text, uuid), public.module_on_for_adult(text, uuid)
  from public, anon, authenticated;

-- The helper's checks stay as they are, inside; the module comes first so nothing is counted.
alter function public.helper_take(uuid, uuid, boolean) rename to helper_take_checks;
revoke all on function public.helper_take_checks(uuid, uuid, boolean) from service_role;

/** One question (M6 FR-6 to FR-9): the module, then the helper's own switches, caps and counts. */
create function public.helper_take(p_adult uuid, p_learner uuid, p_on_lesson boolean)
returns table (allowed boolean, reason text, audience text, grade_band text, names text[])
language plpgsql security definer
set search_path = ''
as $$
begin
  if (p_adult is null) <> (p_learner is null)
     and (select s.enabled from public.helper_settings s where s.id = 1)
     and ((p_adult is not null and not public.module_on_for_adult('ai_helper', p_adult))
       or (p_learner is not null and not public.module_on_for_learner('ai_helper_children', p_learner))) then
    return query select false, 'module_off'::text,
      case when p_adult is not null then 'adult' else 'child' end, null::text, null::text[];
    return;
  end if;
  return query select * from public.helper_take_checks(p_adult, p_learner, p_on_lesson);
end
$$;
revoke all on function public.helper_take(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.helper_take(uuid, uuid, boolean) to service_role;

-- The weekly question: off for a class whose organisation has parent engagement off.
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
           or not public.module_on('parent_engagement', c.organisation_id),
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

revoke all on function public.home_due(timestamptz) from public, anon, authenticated;
grant execute on function public.home_due(timestamptz) to service_role;
