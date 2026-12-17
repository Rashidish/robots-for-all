-- Voice VO-d5 (docs/specs/voice.md VO-11, use case 9): spoken countdowns on the competition big
-- screen are a sub-switch of the voice module in the module register's mirror (migration 0187),
-- with its site switch voice_events (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the
-- two the same). The screen's own device speaks: nothing reaches the server.

insert into public.module_subs (id, module, feature) values
  ('voice.events', 'voice', 'voice_events');
