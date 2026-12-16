-- Voice VO-b1 (spec docs/specs/voice.md VO-11): the voice module, mirroring the register in
-- packages/modules/src/modules.ts. Core learning (accessibility): on for every kind of
-- organisation; the platform can switch it off, and an organisation's own admin may hide it for
-- its members. Its site feature switch `voice` hides the player on the site's pages. Per-library
-- sub-switches come with each library's voice (VO-c, VO-d). Nothing here stores anything about
-- a person: the player plays files and the phone's own voice, and asks no server.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('voice', 'learning', 'core', null, '{}', 'voice', null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'voice', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('voice');
