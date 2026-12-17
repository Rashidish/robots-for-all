-- Modules MOD-g4c (docs/specs/modules.md §5.8): Junior's Stories is a sub-switch of the Junior
-- module in the module register's mirror (migration 0187), with its site switch junior_stories
-- (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same). Stories keep
-- everything on the phone; nothing is stored on the server.

insert into public.module_subs (id, module, feature) values
  ('junior.stories', 'junior', 'junior_stories');
