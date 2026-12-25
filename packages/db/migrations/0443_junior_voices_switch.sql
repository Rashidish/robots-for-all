-- Modules MOD-g4ab (docs/specs/modules.md §5.8): recorded voices in Junior stories (junior stories
-- §5: a child's line, filtered into a cartoon voice on the phone, kept only on that phone and never
-- uploaded) are a sub-switch of the Junior module in the module register's mirror (migration
-- 0187), site switch junior_voices, on (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps
-- the two the same). Read for the platform: the stories page is static and nothing reaches the
-- server, so the database holds only the switch.
--
-- Off, the stories page has no microphone and records nothing new; cartoon lines already kept on a
-- phone stay there and still play, and the ready-made sounds carry on.

insert into public.module_subs (id, module, feature) values
  ('junior.voices', 'junior', 'junior_voices');
