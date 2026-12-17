-- Modules MOD-g4e (docs/specs/modules.md §5.8): the electronics lab's sub-switches in the module
-- register's mirror (migration 0187), with their site switches (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same). Saving: My circuits, kept on the phone. Hand in: a
-- lesson's hand-in asks for a circuit from the lab. Both are on the phone only: nothing new is
-- stored on the server.

insert into public.module_subs (id, module, feature) values
  ('electronics_lab.saving', 'electronics_lab', 'lab_saving'),
  ('electronics_lab.hand_in', 'electronics_lab', 'lab_hand_in');
