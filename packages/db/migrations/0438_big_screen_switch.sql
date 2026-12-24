-- Modules MOD-g4aa (docs/specs/modules.md §5.8): the big screen (competitions CPT-4b, CP-17 to
-- CP-19) is a sub-switch of the competitions module in the module register's mirror (migration
-- 0187), site switch big_screen, on (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the
-- two the same).
--
-- The big screen is a static page that reads what the event day page already reads, so the site
-- switch does the work and the database only mirrors it, read for the platform: off,
-- /competitions/screen/ says so and loads nothing, and the Big screen links go. Scoring, results
-- and the event day page carry on.

insert into public.module_subs (id, module, feature) values
  ('competitions.big_screen', 'competitions', 'big_screen');
