-- Modules MOD-g4y (docs/specs/modules.md §5.8): the Python pathway's Write and Build stages
-- (python pathway PY-2: stages 3 and 4) are a sub-switch of the Python pathway module in the module
-- register's mirror (migration 0187), site switch python_write_build, on
-- (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same).
--
-- Lesson pages are static, so the site switch does the work and the database only mirrors it, read
-- for the platform: off, a stage 3 or 4 lesson's page says so in place of its Open in the editor
-- link. The lesson's words stay to read and programs already saved stay in My programs.

insert into public.module_subs (id, module, feature) values
  ('python.write_build', 'python', 'python_write_build');
