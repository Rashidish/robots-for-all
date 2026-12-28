-- Modules MOD-g4bs (docs/specs/modules.md §5.8, Live help sessions): video quality, and data
-- saver's minimum and ceiling, as quality limits in the register, so the back office shows them
-- with the others. All three live in code today (packages/live policy.ts, the rules the session
-- service, the coach studio and the learner view share), so they are fixed: the floor and the
-- ceiling are today's value and the screen offers nothing to set until the session service reads
-- them from here (as the lab's 6 V cap, migration 0187, and the Junior clip length, 0550). The
-- unit is the picture's height in pixels (180p, 360p, 720p):
--   * live_sessions.top_quality: the highest quality anyone is sent, 720p (a coach may choose
--     lower for a session, never higher);
--   * live_sessions.saver_top_quality: data saver's ceiling, 360p for a learner's main view (an
--     extra view becomes still pictures);
--   * live_sessions.saver_least_quality: the lowest quality sent, 180p, data saver included;
--     a learner who needs less data chooses Audio + code only.
-- Nothing changes today.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('live_sessions.top_quality', 'live_sessions', null, 'quality', 'pixels', 'platform', null,
     'max', 720, 720, 720, false, array['platform'],
     'packages/live policy PLATFORM_DEFAULTS.maxQuality'),
    ('live_sessions.saver_top_quality', 'live_sessions', null, 'quality', 'pixels', 'platform',
     null, 'max', 360, 360, 360, false, array['platform'], 'packages/live policy learnerPlan'),
    ('live_sessions.saver_least_quality', 'live_sessions', null, 'quality', 'pixels', 'platform',
     null, 'min', 180, 180, 180, false, array['platform'], 'packages/live policy QUALITIES');
