-- Cyber CY-b2 (spec docs/specs/cyber.md CY-7, CY-14): recorded narration is a sub-switch of the
-- libraries module in the module register's mirror (migration 0187), with its site switch narration
-- (packages/modules/src/limits.ts SUB_SWITCHES). Recordings are made once and reviewed before the
-- build; nothing about listening reaches the server.

insert into public.module_subs (id, module, feature) values
  ('libraries.narration', 'libraries', 'narration');
