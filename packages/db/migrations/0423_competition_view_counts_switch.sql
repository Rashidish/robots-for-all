-- Modules MOD-g4k (docs/specs/modules.md §5.8): anonymous view counts of competitions (CPT-6,
-- migration 0059) are a sub-switch of the competitions module in the module register's mirror
-- (migration 0187), with its site switch competition_views (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same).
--   * Off for the platform, a kind of organisation or the organiser's organisation, nothing new is
--     counted for that competition. Counts already made stay in its statistics and in impact
--     reporting.

insert into public.module_subs (id, module, feature) values
  ('competitions.view_counts', 'competitions', 'competition_views');

create or replace function public.count_competition_view(p_id uuid, p_page text, p_signed_in boolean)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if p_page is null or p_page not in ('competition', 'leaderboard', 'results') then return false; end if;
  select c.organisation_id into v_org from public.competitions c
   where c.id = p_id and c.status <> 'draft';
  if not found then return false; end if;
  if not public.module_sub_on('competitions.view_counts', v_org) then return false; end if;
  if not public.counter_room() then return false; end if;
  insert into public.competition_views as v (competition_id, page, signed_in, views)
  values (p_id, p_page::public.competition_page, coalesce(p_signed_in, false), 1)
  on conflict (competition_id, day, page, signed_in) do update set views = v.views + 1;
  return true;
end
$$;
