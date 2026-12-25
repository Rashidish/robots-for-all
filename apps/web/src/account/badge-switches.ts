// The badge wall's site switches (badge wall spec BW-11): Badge wall, Class wall and Posters, sub-
// switches of the certificates module, and Badge sharing (MOD-g4g), a sub-switch of parent
// engagement, with the weekly question (MOD-g4i) and Try at home (MOD-g4j). The page carries each
// as a data attribute; a switch is on unless the page says it is off. Collect mode (MOD-g4l), a
// sub-switch of submissions, and the SA-SAMS sheet (MOD-g4p), a
// sub-switch of formal assessment, ride the same way, as do Parent badges (MOD-g4aa)
// and names on certificates (MOD-g4ad), and teachers' and parents' new learner accounts (MOD-g4ag,
// MOD-g4ah), sub-switches of accounts, and moderation by people (MOD-g4ai), a sub-switch of
// formal assessment.

export type BadgeSwitch =
  | 'badge-wall'
  | 'class-wall'
  | 'posters'
  | 'badge-sharing'
  | 'weekly-question'
  | 'try-at-home'
  | 'collect'
  | 'sa-sams'
  | 'parent-badges'
  | 'cert-names'
  | 'teacher-learners'
  | 'parent-learners'
  | 'school-moderation';

export const badgeSwitchOn = (name: BadgeSwitch): boolean =>
  typeof document === 'undefined' || document.querySelector(`[data-${name}="off"]`) === null;
