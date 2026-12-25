-- Modules MOD-g4ak (docs/specs/modules.md §5.8): adults asking the AI helper on lesson pages
-- (M6 FR-1) is a sub-switch of the AI helper module in the module register's mirror (migration
-- 0187), with its site switch helper_lessons, on (packages/modules/src/limits.ts SUB_SWITCHES; a
-- test keeps the two the same).
--   * Read for the platform only, like the home page (MOD-g4af): an adult may work in several
--     organisations, so no one organisation's setting decides it (the module itself is still
--     checked for the adult's organisations first, as before).
--   * Off, helper_take answers 'lessons_off' (before anything is counted) for an adult's question
--     on a lesson page; the page says so in plain words and the adult asks from the home page.
--   * Children are not part of it: they ask on lesson pages only (the AI helper for children has
--     no other place), and that stays as it is. Common questions on lesson pages carry on.
--   * Nothing is stored by the helper's questions, so nothing is kept or deleted.

insert into public.module_subs (id, module, feature) values
  ('ai_helper.lesson_pages', 'ai_helper', 'helper_lessons');

/** One question (M6 FR-6 to FR-9): the module, the adult's place to ask, then the helper's checks. */
create or replace function public.helper_take(p_adult uuid, p_learner uuid, p_on_lesson boolean)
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
  -- Asking from the home page (MOD-g4af): off for the platform, adults ask on lesson pages only.
  if p_adult is not null and p_learner is null and not coalesce(p_on_lesson, false)
     and (select s.enabled from public.helper_settings s where s.id = 1)
     and exists (select 1 from public.module_sub_values v
                  where v.sub = 'ai_helper.home_page' and v.level = 'platform' and not v.is_on) then
    return query select false, 'home_off'::text, 'adult'::text, null::text, null::text[];
    return;
  end if;
  -- Asking on lesson pages (MOD-g4ak): off for the platform, adults ask from the home page only.
  if p_adult is not null and p_learner is null and coalesce(p_on_lesson, false)
     and (select s.enabled from public.helper_settings s where s.id = 1)
     and exists (select 1 from public.module_sub_values v
                  where v.sub = 'ai_helper.lesson_pages' and v.level = 'platform' and not v.is_on) then
    return query select false, 'lessons_off'::text, 'adult'::text, null::text, null::text[];
    return;
  end if;
  return query select * from public.helper_take_checks(p_adult, p_learner, p_on_lesson);
end
$$;
revoke all on function public.helper_take(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.helper_take(uuid, uuid, boolean) to service_role;
