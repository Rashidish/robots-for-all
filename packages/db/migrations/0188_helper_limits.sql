-- Modules MOD-f3a (docs/specs/modules.md MOD-25, MOD-26, MOD-31): the AI helper enforces its caps
-- through the module limits (migration 0187) instead of reading its settings directly.
--   * The values are the same: the platform's value of each cap is still its setting on the
--     helper's own screen, so nothing changes until a kind, organisation or class sets a tighter
--     one.
--   * A learner's daily cap and each class's cap per learner read the class's value (an
--     organisation's admin can set a lower one for a class); the stricter class wins, as before.
--   * Children's questions a day is a safety limit: never more than its default of 5, even if the
--     helper's screen is set higher (spec §5.7).
--   * An adult's daily cap is the platform's (a kind or organisation value for adults waits for
--     the rule on people in more than one organisation).
-- The reasons the helper gives at a cap are unchanged, and the page says them in plain words.

create or replace function public.helper_take_checks(p_adult uuid, p_learner uuid,
  p_on_lesson boolean)
returns table (allowed boolean, reason text, audience text, grade_band text, names text[])
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.helper_settings;
  v_subject uuid := coalesce(p_adult, p_learner);
  v_audience text := case when p_adult is not null then 'adult' else 'child' end;
  v_day date := public.helper_today();
  v_month date := date_trunc('month', v_day)::date;
  v_used public.helper_usage;
  v_m public.helper_month;
  v_grade int;
  v_band text;
  v_names text[];
  v_class record;
  v_cap bigint;
  v_x bigint;
begin
  if (p_adult is null) = (p_learner is null) then
    raise exception 'one asker: an adult or a learner' using errcode = '22023';
  end if;
  select * into s from public.helper_settings where id = 1;
  if not s.enabled then
    return query select false, 'off', v_audience, null::text, null::text[]; return;
  end if;
  if p_adult is not null and not exists (
       select 1 from public.adults a where a.user_id = p_adult
          and (a.locked_until is null or a.locked_until < now())) then
    return query select false, 'no_account', v_audience, null::text, null::text[]; return;
  end if;

  if p_learner is not null then
    if not s.children_enabled then
      return query select false, 'children_off', v_audience, null::text, null::text[]; return;
    end if;
    if not coalesce(p_on_lesson, false) then
      return query select false, 'lesson_only', v_audience, null::text, null::text[]; return;
    end if;
    select l.grade into v_grade from public.learners l where l.id = p_learner;
    if v_grade is null or not public.has_consent(p_learner, 'record')
       or not public.has_helper_consent(p_learner) then
      return query select false, 'no_consent', v_audience, null::text, null::text[]; return;
    end if;
    -- The stricter class wins: any class with the switch off stops it.
    if exists (select 1 from public.class_learners cl join public.classes c on c.id = cl.class_id
                where cl.learner_id = p_learner and not c.helper_allowed) then
      return query select false, 'class_off', v_audience, null::text, null::text[]; return;
    end if;
    -- Each class's own daily cap.
    for v_class in
      select c.id, c.organisation_id as org,
             (select count(*) from public.class_learners x where x.class_id = c.id) as size
        from public.class_learners cl join public.classes c on c.id = cl.class_id
       where cl.learner_id = p_learner
    loop
      if coalesce((select u.asked from public.helper_class_usage u
                    where u.class_id = v_class.id and u.day = v_day), 0)
         >= v_class.size * public.module_limit_value('ai_helper.questions_per_learner_class_day',
                                                     v_class.org, 'class', v_class.id) then
        return query select false, 'class_cap', v_audience, null::text, null::text[]; return;
      end if;
    end loop;
    v_band := case when v_grade <= 4 then '3-4' when v_grade <= 6 then '5-6' else '7-9' end;
  end if;

  select * into v_used from public.helper_usage u where u.subject = v_subject and u.day = v_day;
  if coalesce(v_used.refused, 0) >= s.refusals_to_pause then
    return query select false, 'paused', v_audience, v_band, null::text[]; return;
  end if;
  -- The caps through the module limits (MOD-f3): a child's is the tightest of their classes
  -- (a safety limit: never more than its default); an adult's is the platform's.
  if p_adult is not null then
    v_cap := public.module_limit_value('ai_helper.questions_per_person_day');
  else
    v_cap := public.module_limit_value('ai_helper_children.questions_per_child_day');
    for v_x in
      select public.module_limit_value('ai_helper_children.questions_per_child_day',
               c.organisation_id, 'class', c.id)
        from public.class_learners cl join public.classes c on c.id = cl.class_id
       where cl.learner_id = p_learner
    loop
      v_cap := least(v_cap, v_x);
    end loop;
  end if;
  if coalesce(v_used.asked, 0) >= v_cap then
    return query select false, 'daily_cap', v_audience, v_band, null::text[]; return;
  end if;
  select * into v_m from public.helper_month m where m.month = v_month;
  if coalesce(v_m.questions, 0) >= public.module_limit_value('ai_helper.questions_platform_month') then
    return query select false, 'month_cap', v_audience, v_band, null::text[]; return;
  end if;
  if coalesce(v_m.spend_cents, 0) >= public.module_limit_value('ai_helper.rand_platform_month') then
    return query select false, 'budget', v_audience, v_band, null::text[]; return;
  end if;

  -- Count it.
  insert into public.helper_usage as u (subject, day, asked) values (v_subject, v_day, 1)
  on conflict (subject, day) do update set asked = u.asked + 1;
  insert into public.helper_month as m (month, questions) values (v_month, 1)
  on conflict (month) do update set questions = m.questions + 1;
  if p_learner is not null then
    insert into public.helper_class_usage as u (class_id, day, asked)
      select cl.class_id, v_day, 1 from public.class_learners cl where cl.learner_id = p_learner
    on conflict (class_id, day) do update set asked = u.asked + 1;
  end if;
  perform public.helper_count_day(v_audience, 1, 0, 0, 0, 0);

  -- Nicknames to strip: an adult's children and the learners in their classes; a child's own
  -- and their classmates'.
  if p_adult is not null then
    select coalesce(array_agg(distinct l.nickname), '{}') into v_names from public.learners l
     where exists (select 1 from public.learner_guardians g where g.learner_id = l.id and g.user_id = p_adult)
        or exists (select 1 from public.class_learners cl join public.class_staff cs on cs.class_id = cl.class_id
                    where cl.learner_id = l.id and cs.user_id = p_adult);
  else
    select coalesce(array_agg(distinct l.nickname), '{}') into v_names from public.learners l
     where l.id = p_learner or exists (
       select 1 from public.class_learners a join public.class_learners b on b.class_id = a.class_id
        where a.learner_id = p_learner and b.learner_id = l.id);
  end if;
  return query select true, null::text, v_audience, v_band, v_names;
end
$$;
