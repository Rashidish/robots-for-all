-- Nuggets NG-a (docs/specs/nuggets.md NG-50): the module nuggets, mirroring the register in
-- packages/modules/src/modules.ts.
--   * nuggets: Core learning (CLAUDE.md §2.6: never sold or withheld from one organisation).
--     Its platform switch on the site is the site feature switch nuggets (off until the first
--     Nuggets are reviewed; the drafts preview shows them), and module_switches here for the server.
--   * adventure, nuggets_wall and nuggets_builder come with NG-b, NG-e and NG-g.
-- Nothing here stores anything about a person: a Nugget's stars stay on the device for now (NG-2).

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('nuggets', 'learning', 'core', null, '{}', 'nuggets', null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'nuggets', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('nuggets');
