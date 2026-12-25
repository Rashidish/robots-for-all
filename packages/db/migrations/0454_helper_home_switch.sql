-- Modules MOD-g4af (docs/specs/modules.md §5.8): asking the AI helper from the adult's home page
-- (M6 FR-1, the account page) is a sub-switch of the AI helper module in the module register's
-- mirror (migration 0187), with its site switch helper_home, on (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same).
--   * Read for the platform only: the home page is the adult's own, and an adult may work in
--     several organisations, so no one organisation's setting decides it (the module itself is
--     still checked for the adult's organisations first, as before).
--   * Off, helper_take answers 'home_off' (before anything is counted) for an adult's question
--     that is not on a lesson page; the page has no helper button on the home page and says so in
--     plain words if an old page asks. Lesson pages carry on, and children only ever ask there.
--   * Nothing is stored by the helper's questions, so nothing is kept or deleted.

insert into public.module_subs (id, module, feature) values
  ('ai_helper.home_page', 'ai_helper', 'helper_home');

/** One question (M6 FR-6 to FR-9): the module, the home page, then the helper's own checks. */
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
  return query select * from public.helper_take_checks(p_adult, p_learner, p_on_lesson);
end
$$;
revoke all on function public.helper_take(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.helper_take(uuid, uuid, boolean) to service_role;
