-- Modules MOD-g4h (docs/specs/modules.md §5.8): Make my own version in the community project
-- library (project library PL-7, migration 0150) is a sub-switch of the community projects module
-- in the module register's mirror (migration 0187), with its site switch project_remix
-- (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * Off (or the module stopped), nothing new is marked as a remix; the share itself still goes
--     through as the maker's own project. Credits already given stay, so nothing is deleted.

insert into public.module_subs (id, module, feature) values
  ('community_projects.remixing', 'community_projects', 'project_remix');

/**
 * Marks the caller's own share as a remix of a published project (not their own). Only before
 * it is first published, so a credit can't be moved later; marking it again with the same
 * original is harmless. Refused while remixing is switched off (MOD-g4h).
 */
create or replace function public.library_mark_remix(p_id text, p_original text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  p public.library_projects;
  o public.library_projects;
begin
  select * into p from public.library_projects where id = p_id for update;
  if p.id is null
     or (v_learner is null and v_adult is null)
     or p.owner_learner is distinct from v_learner or p.owner_adult is distinct from v_adult then
    raise exception 'not your project' using errcode = '42501';
  end if;
  if not public.module_sub_on('community_projects.remixing') then
    raise exception 'remixing is switched off' using errcode = '42501';
  end if;
  select * into o from public.library_projects where id = p_original;
  if o.id is null or not public.library_is_public(o) then
    raise exception 'no such project to remix' using errcode = 'P0002';
  end if;
  if o.id = p.id or (o.owner_learner is not null and o.owner_learner = v_learner)
     or (o.owner_adult is not null and o.owner_adult = v_adult) then
    raise exception 'a remix is of someone else''s project' using errcode = '22023';
  end if;
  if p.remix_of is not distinct from o.id then
    return;
  end if;
  if p.published_at is not null then
    raise exception 'a published project can''t become a remix' using errcode = '22023';
  end if;
  update public.library_projects set remix_of = o.id where id = p.id;
end
$$;

