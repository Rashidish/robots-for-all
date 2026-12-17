-- Guides GD-5 (spec docs/specs/guides.md): the hints sub-switch of the guides module, mirroring
-- packages/modules/src/limits.ts. Off, a tool's panels show no ? and the guides still work from
-- Help. Nothing here stores anything about a person.

insert into public.module_subs (id, module, feature) values
  ('guides.hints', 'guides', 'guides_hints');
