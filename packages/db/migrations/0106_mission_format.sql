-- Event builder EV-d part 2 (docs/specs/event-builder.md EV-18): the mission format, for events
-- scored on a mission score sheet. On its own, because a new enum value can't be used in the same
-- transaction that adds it (migration 0107 uses it).
alter type public.competition_format add value if not exists 'robot_missions';
