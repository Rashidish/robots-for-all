-- Guides GD-13 (spec docs/specs/guides.md): the guides module, mirroring the register in
-- packages/modules/src/modules.ts. Core learning: on for every kind of organisation; the platform
-- can switch it off, and an organisation's admin may hide it for its members. Off, the tools work
-- as before, without Help. Its sub-switch is the first-time tour (site switch guides_tour); the
-- hints and counts sub-switches come with GD-b and GD-c. Nothing here stores anything about a
-- person: the device alone remembers that a tour was seen.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('guides', 'learning', 'core', null, '{}', 'guides', null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'guides', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('guides');
insert into public.module_subs (id, module, feature) values
  ('guides.tour', 'guides', 'guides_tour');
