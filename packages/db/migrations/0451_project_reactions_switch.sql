-- Modules MOD-g4ac (docs/specs/modules.md §5.8): reactions in the community project library
-- (project library PL-6, migration 0148; §5.8 lists them as "comments": the library has reactions
-- and no comments) are a sub-switch of the community projects module in the module register's
-- mirror (migration 0187), with its site switch project_reactions, on
-- (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * Read for the platform: a project's readers come from every organisation, so no one
--     organisation's setting fits.
--   * Off, no new reaction is given or changed (a trigger on library_reactions, so every way in is
--     covered) and library_reactions_of says reacting isn't open, so the page shows no 🙂 button.
--     Reactions and counts already given stay and still show, and points from them (PL-e1) stay;
--     the database still lets someone take their own reaction back.

insert into public.module_subs (id, module, feature) values
  ('community_projects.reactions', 'community_projects', 'project_reactions');

/** Refuses a new or changed reaction while reactions are switched off for the platform. */
create function public.library_reactions_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.module_sub_on('community_projects.reactions', null) then
    raise exception 'reactions are switched off' using errcode = '42501';
  end if;
  return new;
end
$$;

-- BEFORE INSERT fires for library_react's insert ... on conflict too, so changes are covered.
create trigger library_reactions_guard before insert or update on public.library_reactions
  for each row execute function public.library_reactions_guard();

revoke all on function public.library_reactions_guard() from public, anon, authenticated;

/** A project's reactions (migration 0148), now with can_react false while reactions are off. */
create or replace function public.library_reactions_of(p_project text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when p.id is null then null else jsonb_build_object(
    'counts', coalesce((select jsonb_object_agg(kind, n) from (
        select r.kind, count(*) as n from public.library_reactions r
         where r.project = p.id group by r.kind) c), '{}'::jsonb),
    'mine', (select r.kind from public.library_reactions r
              where r.project = p.id and r.reactor = public.library_reactor()),
    'can_react', ((public.current_learner() is not null
                    and public.legal_switch_on('community_projects_children'))
                 or public.current_adult() is not null)
                 and public.module_sub_on('community_projects.reactions', null),
    'own', p.owner_learner is not distinct from public.current_learner() and p.owner_learner is not null
           or p.owner_adult is not distinct from public.current_adult() and p.owner_adult is not null)
  end
    from (select null) x
    left join public.library_projects p on p.id = p_project and public.library_is_public(p)
$$;
