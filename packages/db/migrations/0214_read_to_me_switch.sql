-- Cyber CY-b1 (spec docs/specs/cyber.md CY-6, CY-14): Read to me is a sub-switch of the libraries
-- module in the module register's mirror (migration 0187), with its site switch read_to_me
-- (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same). The device's voice
-- reads on the phone: nothing about the reader reaches the server.

insert into public.module_subs (id, module, feature) values
  ('libraries.read_to_me', 'libraries', 'read_to_me');
