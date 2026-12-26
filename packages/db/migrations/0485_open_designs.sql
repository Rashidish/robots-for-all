-- Open designs OD-a1 (docs/specs/open-designs.md OD-4, OD-5, OD-14): the switches and the module
-- for the open designs library, outside designs under open licences adapted to our rules for
-- free use only. Private class: it reads the tiers and add-ons of migration 0461.
--   * Legal switches open_designs (the library) and open_designs_ai (AI drafting of adapted
--     lessons, OD-14), both off until the lawyer's sign-off is recorded (lawyer review §3.19).
--   * The module open_designs: an add-on behind its legal switch, its platform switch off by
--     default, mirroring packages/modules/src/modules.ts.
--   * Never sold (OD-5): it can't be put in any package, tier or add-on (a trigger), and
--     open_designs_stopped() refuses it to anyone acting inside an organisation on a paid tier
--     or add-on, whatever the switches say. A person's own free account may see it.
-- Nothing here stores anything about a person.

insert into public.legal_switches (key, about, review_ref) values
  ('open_designs',
   'Open designs library: outside cardboard designs under open licences, adapted as lessons for free use only, each keeping its maker''s licence and credit (open designs OD-4).',
   'Open designs library (lawyer review §3.19)'),
  ('open_designs_ai',
   'Open designs: AI drafts of adapted lessons through the helper service, reviewed by a person before publishing (open designs OD-14).',
   'Open designs library (lawyer review §3.19)');

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('open_designs', 'learning', 'addon', 'open_designs', '{}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'open_designs', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
-- Off by default for free users too (OD-4): the owner switches it on in the back office.
insert into public.module_switches (module, is_on) values ('open_designs', false);

/** Never in a package, tier or add-on (OD-5). */
create function public.open_designs_never_sold() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.module = 'open_designs' then
    raise exception 'open designs are for free use only: never in a package, tier or add-on'
      using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function public.open_designs_never_sold() from public, anon, authenticated;
create trigger open_designs_never_sold before insert or update on public.module_package_items
  for each row execute function public.open_designs_never_sold();

/**
 * Does this organisation pay (OD-5)? A tier other than the free Starter, a plain package, or
 * any add-on: given through an outcome package or as its own settings for an add-on's modules.
 */
create function public.organisation_pays(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_org is not null and (
    exists (select 1 from public.organisation_packages op
             where op.organisation_id = p_org and op.package_id <> 'starter')
    or exists (select 1 from public.organisation_outcome_packages oo
                join public.outcome_packages o on o.id = oo.outcome_package
               where oo.organisation_id = p_org
                 and (cardinality(o.addons) > 0 or cardinality(oo.addon_modules) > 0
                      or o.tier <> 'starter'))
    or exists (select 1 from public.module_org_settings s
                join public.module_package_items i on i.module = s.module
                join public.module_packages p on p.id = i.package_id and p.role = 'addon'
               where s.organisation_id = p_org and s.is_on))
$$;
revoke all on function public.organisation_pays(uuid) from public, anon, authenticated;

/**
 * Why the library is off for this person here, or null when it is open (OD-4, OD-5). p_org is
 * the organisation they act inside (null: their own account). A learner always acts inside
 * their classes' organisations. 'paying' wins over every switch.
 */
create function public.open_designs_stopped(p_org uuid) returns text
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if public.organisation_pays(p_org) then return 'paying'; end if;
  if public.current_learner() is not null and exists (
    select 1 from public.class_learners cl join public.classes c on c.id = cl.class_id
     where cl.learner_id = public.current_learner() and public.organisation_pays(c.organisation_id))
  then
    return 'paying';
  end if;
  return public.module_stopped_by('open_designs', p_org);
end
$$;
revoke all on function public.open_designs_stopped(uuid) from public;
grant execute on function public.open_designs_stopped(uuid) to anon, authenticated;
