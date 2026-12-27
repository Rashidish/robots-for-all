-- The Mpho and Bona adventure NG-b (docs/specs/nuggets.md NG-10, NG-50): the module adventure,
-- mirroring the register in packages/modules/src/modules.ts.
--   * adventure: Core learning (CLAUDE.md §2.6: never sold or withheld from one organisation).
--     Its platform switch on the site is the site feature switch adventure (off until the first
--     chapter is reviewed; the drafts preview shows it), and module_switches here for the server.
-- Nothing here stores anything about a person: a level's stars stay on the device for now (NG-2).

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('adventure', 'learning', 'core', null, '{}', 'adventure', null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'adventure', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('adventure');
