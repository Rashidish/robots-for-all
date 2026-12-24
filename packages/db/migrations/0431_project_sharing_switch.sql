-- Modules MOD-g4t (docs/specs/modules.md §5.8): sharing to the community project library (project
-- library PL-1 to PL-6, migrations 0143, 0145, 0217) is a sub-switch of the community projects
-- module in the module register's mirror (migration 0187), with its site switch project_sharing
-- (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * Read for the platform, a kind and the organisation the share is credited to (a learner's
--     school or club, or the adult's chosen organisation), else the platform.
--   * Off, no new share or re-share is taken (a trigger on library_projects, so every way in is
--     covered) and library_can_share says sharing isn't open, so the page shows no Share button.
--     Projects already shared stay as they are: published ones stay public, the judge carries on
--     with those waiting, and makers can still withdraw or appeal theirs.

insert into public.module_subs (id, module, feature) values
  ('community_projects.sharing', 'community_projects', 'project_sharing');

/** Refuses a new share or a re-share while sharing is switched off for its organisation. */
create function public.library_sharing_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.module_sub_on('community_projects.sharing', new.credit_org) then
    raise exception 'sharing projects is switched off' using errcode = '42501';
  end if;
  return new;
end
$$;

-- BEFORE INSERT fires for library_share's insert ... on conflict too, so re-shares are covered.
create trigger library_sharing_guard before insert on public.library_projects
  for each row execute function public.library_sharing_guard();

revoke all on function public.library_sharing_guard() from public, anon, authenticated;

/** Whether the caller may share now (migration 0145), now also closed while sharing is off. */
create or replace function public.library_can_share()
returns table (open boolean, learner boolean, paused_until timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_paused timestamptz;
  v_org uuid;
begin
  if v_learner is null and v_adult is null then
    return query select false, false, null::timestamptz;
    return;
  end if;
  if v_learner is not null then
    select c.organisation_id into v_org from public.class_learners cl
      join public.classes c on c.id = cl.class_id where cl.learner_id = v_learner
     order by c.organisation_id limit 1;
  end if;
  v_paused := public.library_paused_until(v_learner, v_adult);
  return query select
    v_paused is null
      and (v_learner is null or public.legal_switch_on('community_projects_children'))
      and public.module_sub_on('community_projects.sharing', v_org),
    v_learner is not null, v_paused;
end
$$;
