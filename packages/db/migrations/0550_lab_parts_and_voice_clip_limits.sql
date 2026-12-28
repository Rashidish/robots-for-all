-- Modules MOD-g4bp and MOD-g4bq (docs/specs/modules.md §5.8): two limits that live in code on the
-- phone, registered so the back office shows them with the others. Both are fixed: the floor and
-- the ceiling are today's value, so the screen offers nothing to set until a service reads them
-- from here (as the lab's 6 V cap, electronics_lab.volts, migration 0187).
--   * junior.voice_seconds (Junior, recorded voices): a child's story line is recorded for at
--     most 5 seconds on the phone, then filtered to a cartoon voice and kept only there
--     (apps/web junior/voices.ts MAX_MS). A safety limit: never longer.
--   * electronics_lab.parts_per_circuit (Electronics lab): a circuit holds at most 40 parts
--     (packages/circuit model.ts LIMITS.parts); a longer one is refused when it is opened,
--     saved or handed in.
-- Nothing changes today.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('junior.voice_seconds', 'junior', null, 'size', 'seconds', 'child', null, 'max',
     5, 5, 5, true, array['platform'], 'apps/web junior/voices MAX_MS'),
    ('electronics_lab.parts_per_circuit', 'electronics_lab', null, 'size', 'count', 'platform',
     null, 'max', 40, 40, 40, false, array['platform'], 'packages/circuit LIMITS.parts');
