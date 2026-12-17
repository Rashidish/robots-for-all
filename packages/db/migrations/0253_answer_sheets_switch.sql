-- Modules MOD-g4d (docs/specs/modules.md §5.8): answer sheets are a sub-switch of the lessons
-- module in the module register's mirror (migration 0187), with its site switch answer_sheets
-- (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same). Codes on sheets
-- already printed still work.

insert into public.module_subs (id, module, feature) values
  ('lessons.answer_sheets', 'lessons', 'answer_sheets');
