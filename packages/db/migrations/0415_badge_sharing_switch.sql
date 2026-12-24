-- Modules MOD-g4g (docs/specs/modules.md §5.8): sharing a parent badge on its public page
-- (/badge/?c=, parent engagement PE-18a, migration 0067) is a sub-switch of the parent engagement
-- module in the module register's mirror (migration 0187), with its site switch badge_sharing
-- (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * Off (or the module stopped), the server shares nothing new and the public page finds
--     nothing; no share is deleted, so links work again when it is switched back on.
--   * Stopping sharing (parent_badge_unshare) always works.

insert into public.module_subs (id, module, feature) values
  ('parent_engagement.badge_sharing', 'parent_engagement', 'badge_sharing');

create or replace function public.parent_badge_share(p_badge text, p_name text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.current_adult();
  v_code text;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if v_user is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not public.module_sub_on('parent_engagement.badge_sharing') then
    raise exception 'sharing badges is switched off' using errcode = '42501';
  end if;
  update public.parent_badge_awards a
     set share_code = coalesce(a.share_code, left(replace(gen_random_uuid()::text, '-', ''), 16)),
         shared_at = coalesce(a.shared_at, now()),
         share_name = v_name
   where a.user_id = v_user and a.badge_id = p_badge
   returning a.share_code into v_code;
  if v_code is null then
    raise exception 'you have not earned this badge' using errcode = '22023';
  end if;
  return v_code;
end
$$;

create or replace function public.shared_parent_badge(p_code text)
returns table (badge_id text, awarded_at date, share_name text)
language sql stable security definer
set search_path = ''
as $$
  select a.badge_id, (a.awarded_at at time zone 'Africa/Johannesburg')::date, a.share_name
    from public.parent_badge_awards a
   where p_code ~ '^[0-9a-f]{16}$' and a.share_code = p_code
     and public.module_sub_on('parent_engagement.badge_sharing')
$$;
