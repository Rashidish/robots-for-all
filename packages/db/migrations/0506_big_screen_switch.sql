-- Modules MOD-g4ar (docs/specs/modules.md §5.8): the competition big screen, /competitions/screen/
-- (competitions CP-17 to CP-19, event builder EV-69), is a sub-switch of the competitions module in
-- the module register's mirror (migration 0187), with its site switch big_screen
-- (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * It starts on, so nothing changes today. Off, the page says so and loads nothing, and the
--     event day and staff pass links to it go; the event day, judging and results carry on.
-- The screen shows only what an event's public follow and results pages already show, and the page
-- is static, so it is read for the platform and nothing is stored or refused on the server.

insert into public.module_subs (id, module, feature) values
  ('competitions.big_screen', 'competitions', 'big_screen');
