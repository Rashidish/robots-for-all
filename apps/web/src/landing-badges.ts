// The landing page's sample badges (landing redesign LP-9), in the hand-off's order: five earned,
// one next, one coming up. Shared by the page and the service worker, which keeps their pictures
// offline so the home page opens with no signal.
export const LANDING_BADGES = [
  ['cardboard-builder', 'earned'],
  ['machine-explorer', 'earned'],
  ['i-can', 'earned'],
  ['python-reader', 'earned'],
  ['robot-coder', 'earned'],
  ['ai-trainer', 'next'],
  ['builder-level', 'coming']
] as const;

export type LandingBadgeState = (typeof LANDING_BADGES)[number][1];
