-- Modules MOD-g4bk and MOD-g4bl (docs/specs/modules.md §5.8, AI helper (adults) and AI helper
-- (children)): questions per minute. Until now only the helper service's address limit (10 a
-- minute from one address, apps/helper wrangler.jsonc) slowed a quick run of questions, and a
-- class on one school connection shares that. Questions per minute are now limits in the
-- register, counted per person:
--   * ai_helper.questions_per_person_minute (MOD-g4bk): an adult's questions in one minute, a rate
--     for the platform only (an adult may work in several organisations, as their daily cap),
--     between 1 and 60, default 10 (the address limit), so nothing changes today.
--   * ai_helper_children.questions_per_child_minute (MOD-g4bl): a child's questions in one
--     minute, a safety rate (only tightened) for the platform, a kind, the organisation and the
--     class, the tightest of the child's classes, between 1 and 10, default 10. A child asks at
--     most 5 a day, so nothing changes today; a school can set 1 a minute for a class.
--   * Past it, helper_take answers 'slow_down' before anything else is counted; the page already
--     says "Too many questions at once. Wait a minute and try again." The minute is the clock's
--     minute (a fixed window); only questions the helper takes are counted.
--   * Nothing about the question is kept: one row per person with the minute and a count.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('ai_helper.questions_per_person_minute', 'ai_helper', null, 'rate', 'count', 'person',
     'minute', 'max', 10, 1, 60, false, array['platform'], 'helper_take (0543)'),
    ('ai_helper_children.questions_per_child_minute', 'ai_helper_children', null, 'rate', 'count',
     'child', 'minute', 'max', 10, 1, 10, true,
     array['platform', 'kind', 'organisation', 'unit'], 'helper_take (0543)');

create table public.helper_minute (
  subject uuid primary key,
  minute timestamptz not null,
  asked int not null default 0 check (asked >= 0)
);
alter table public.helper_minute enable row level security;
-- No policies: read and written only by helper_take below.

/** A person's questions in one minute (MOD-g4bk, MOD-g4bl): the tightest value that applies. */
create or replace function public.helper_minute_cap(p_adult uuid, p_learner uuid)
returns bigint
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_cap bigint;
  v_x bigint;
begin
  if p_adult is not null then
    return least(60, greatest(1, public.module_limit_value('ai_helper.questions_per_person_minute')));
  end if;
  v_cap := public.module_limit_value('ai_helper_children.questions_per_child_minute');
  for v_x in
    select public.module_limit_value('ai_helper_children.questions_per_child_minute',
             c.organisation_id, 'class', c.id)
      from public.class_learners cl join public.classes c on c.id = cl.class_id
     where cl.learner_id = p_learner
  loop
    v_cap := least(v_cap, v_x);
  end loop;
  -- Safety: never more than 10 a minute, never less than 1.
  return least(10, greatest(1, v_cap));
end
$$;
revoke all on function public.helper_minute_cap(uuid, uuid) from public, anon, authenticated;

/**
 * One question (M6 FR-6 to FR-9): the module, the adult's place to ask, questions per minute
 * (MOD-g4bk, MOD-g4bl), then the helper's checks.
 */
create or replace function public.helper_take(p_adult uuid, p_learner uuid, p_on_lesson boolean)
returns table (allowed boolean, reason text, audience text, grade_band text, names text[])
language plpgsql security definer
set search_path = ''
as $$
declare
  v_subject uuid := coalesce(p_adult, p_learner);
  v_now timestamptz := date_trunc('minute', now());
  v_row record;
begin
  if (p_adult is null) <> (p_learner is null)
     and (select s.enabled from public.helper_settings s where s.id = 1)
     and ((p_adult is not null and not public.module_on_for_adult('ai_helper', p_adult))
       or (p_learner is not null and not public.module_on_for_learner('ai_helper_children', p_learner))) then
    return query select false, 'module_off'::text,
      case when p_adult is not null then 'adult' else 'child' end, null::text, null::text[];
    return;
  end if;
  -- Asking from the home page (MOD-g4af): off for the platform, adults ask on lesson pages only.
  if p_adult is not null and p_learner is null and not coalesce(p_on_lesson, false)
     and (select s.enabled from public.helper_settings s where s.id = 1)
     and exists (select 1 from public.module_sub_values v
                  where v.sub = 'ai_helper.home_page' and v.level = 'platform' and not v.is_on) then
    return query select false, 'home_off'::text, 'adult'::text, null::text, null::text[];
    return;
  end if;
  -- Asking on lesson pages (MOD-g4am): off for the platform, adults ask from the home page only.
  if p_adult is not null and p_learner is null and coalesce(p_on_lesson, false)
     and (select s.enabled from public.helper_settings s where s.id = 1)
     and exists (select 1 from public.module_sub_values v
                  where v.sub = 'ai_helper.lesson_pages' and v.level = 'platform' and not v.is_on) then
    return query select false, 'lessons_off'::text, 'adult'::text, null::text, null::text[];
    return;
  end if;
  -- Questions per minute (MOD-g4bk, MOD-g4bl): past it, nothing else is counted.
  if (p_adult is null) <> (p_learner is null)
     and exists (select 1 from public.helper_minute h
                  where h.subject = v_subject and h.minute = v_now
                    and h.asked >= public.helper_minute_cap(p_adult, p_learner)) then
    return query select false, 'slow_down'::text,
      case when p_adult is not null then 'adult' else 'child' end, null::text, null::text[];
    return;
  end if;
  for v_row in select * from public.helper_take_checks(p_adult, p_learner, p_on_lesson) loop
    if v_row.allowed then
      insert into public.helper_minute as h (subject, minute, asked) values (v_subject, v_now, 1)
      on conflict (subject) do update
        set asked = case when h.minute = excluded.minute then h.asked + 1 else 1 end,
            minute = excluded.minute;
    end if;
    return query select v_row.allowed, v_row.reason, v_row.audience, v_row.grade_band, v_row.names;
  end loop;
end
$$;
revoke all on function public.helper_take(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.helper_take(uuid, uuid, boolean) to service_role;
