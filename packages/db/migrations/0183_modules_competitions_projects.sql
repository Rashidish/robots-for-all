-- Modules MOD-c4 (docs/specs/modules.md MOD-14 to MOD-17): competitions, events and community
-- projects use the check.
-- Competitions: CPT-8 already checks the platform switches and each kind of organiser; an
-- organisation's own setting now counts for every competition module the competition needs
-- (competitions, community competitions, simulator challenges, real-robot events, match play,
-- hosted events), not only competitions itself. New competitions and opening one are refused;
-- results stay (CP-39).
-- Community projects: a project is shared to the library only while community_projects is on for
-- its owner (a learner's classes, or an adult's organisations); projects already there stay.
-- The newsletter and the parts pages are per person or public: their platform and legal switches
-- apply, and no organisation setting does.

create or replace function public.competition_stopped_by(p_official boolean,
  p_format public.competition_format, p_template text, p_org uuid, p_class uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  with needs as (
    select n, i from unnest(public.competition_needs(p_official, p_format, p_template, p_org,
      p_class)) with ordinality as x (n, i)
  )
  select coalesce(
    (select n from needs
      where not coalesce((select s.is_on from public.competition_switches s where s.key = needs.n),
                         false)
      order by i limit 1),
    case when not p_official and exists (
           select 1 from public.module_org_settings v join needs on needs.n = v.module
            where v.organisation_id = p_org and not v.is_on)
         then 'organisation' end)
$$;

create function public.library_projects_module_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (new.owner_learner is not null
        and not public.module_on_for_learner('community_projects', new.owner_learner))
     or (new.owner_adult is not null
        and not public.module_on_for_adult('community_projects', new.owner_adult)) then
    raise exception 'Sharing projects is not switched on for your school' using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function public.library_projects_module_guard() from public, anon, authenticated;
create trigger library_projects_module_guard before insert on public.library_projects
  for each row execute function public.library_projects_module_guard();
