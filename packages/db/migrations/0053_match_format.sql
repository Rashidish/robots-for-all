-- Competitions CPT-4c (docs/specs/competitions.md §4.3b): the match-play format for head-to-head
-- games (robot sumo, soccer, tug-of-war). On its own, because a new enum value can't be used in
-- the same transaction that adds it (migration 0054 uses it).
alter type public.competition_format add value if not exists 'robot_match';
