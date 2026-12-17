-- Voice VO-d3 (docs/specs/voice.md VO-11): Read to me on Machines and Electronics topic pages is a
-- sub-switch of the voice module in the module register's mirror (migration 0187), with its site
-- switch voice_topics (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same).
-- The phone reads, or a reviewed recording plays: nothing about the reader reaches the server but
-- the anonymous play count (migration 0247).

insert into public.module_subs (id, module, feature) values
  ('voice.topics', 'voice', 'voice_topics');
