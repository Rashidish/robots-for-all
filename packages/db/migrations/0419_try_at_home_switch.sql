-- Modules MOD-g4j (docs/specs/modules.md §5.8): Try at home pages for families (/home/<lesson>/,
-- parent engagement PE-1) are a sub-switch of the parent engagement module in the module
-- register's mirror (migration 0187), with its site switch try_at_home (packages/modules/src/
-- limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * The pages are static: the site switch hides them and their links. Here, the server takes
--     no new Home builder tick (PE-18, migration 0067) while it is off for the platform or the
--     module is stopped. Ticks and parent badges already given stay.

insert into public.module_subs (id, module, feature) values
  ('parent_engagement.try_at_home', 'parent_engagement', 'try_at_home');

create or replace function public.parent_home_built(p_lesson text) returns text[]
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.current_adult();
begin
  if v_user is null or not public.is_parent() then
    raise exception 'only a parent or guardian can tick this' using errcode = '42501';
  end if;
  if not public.module_sub_on('parent_engagement.try_at_home') then
    raise exception 'Try at home is switched off' using errcode = '42501';
  end if;
  insert into public.parent_home_builds (user_id, lesson_id) values (v_user, p_lesson)
    on conflict do nothing;
  return public.award_parent_badges(v_user);
end
$$;
