// The lesson steps, kept apart from the schema so pages' scripts can use them without loading the
// schema (and the CAPS reference it checks against).
export const PRIMM_STEPS = ['Predict', 'Run', 'Investigate', 'Modify', 'Make'] as const;
/** Junior lessons (Grades R–2, spec docs/specs/junior.md): PRIMM simplified to four steps. */
export const JUNIOR_STEPS = ['Predict', 'Run', 'Try', 'Make'] as const;
/** Phase 0 is Junior (Grades R–2); phases 1–3 are Build, Control, Integrate. */
export const JUNIOR_PHASE = 0;
/** The `##` steps a lesson of this phase has, in order. */
export const stepsFor = (phase: number): readonly string[] =>
  phase === JUNIOR_PHASE ? JUNIOR_STEPS : PRIMM_STEPS;

/** The optional section for families (parent engagement PE-1), after the lesson's steps. */
export const HOME_STEP = 'Try at home';
