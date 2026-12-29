// The child stays in Junior (junior-tab JT-15). Once a phone opens a Junior screen (from the
// picture door, the menu or a Junior sign-in) it remembers that, and any other page sends it back
// to the Junior home, so the browser's back button or the home page can't take a child out.
// Leaving needs the grown-up gate: *Leave the Junior tab* in the frame's grown-ups' panel, or
// *Leave Junior on this phone* in the grown-ups' corner, forget it. Only this phone keeps it;
// nothing is sent.

/** The phone's own note that it is in Junior. */
export const STAY_KEY = 'rfa-junior-stay';

export interface StayPage {
  /** The page's path, with its language prefix. */
  path: string;
  /** A Junior screen (the Junior frame, body[data-junior]). */
  junior: boolean;
  /** A page shown inside another (body[data-bare]). */
  bare: boolean;
}

/**
 * Pages a phone in Junior may open: everything under /junior/ (the grown-ups' corner too),
 * Junior lessons (ids j-…, with their hand-in pages), and the sign-in and register pages a
 * grown-up uses from Junior's try gate.
 */
const ALLOWED = [
  /^(\/[a-z]{2,3})?\/junior\//,
  /^(\/[a-z]{2,3})?\/lessons\/j-/,
  /^(\/[a-z]{2,3})?\/(account|class|me)\/?$/
];

/** True when a phone in Junior may stay on this page. */
export function mayStay(page: StayPage): boolean {
  return page.junior || page.bare || ALLOWED.some((re) => re.test(page.path));
}

/**
 * What to do on arrival: `remember` on a Junior screen, `back` (to the Junior home) on any other
 * page while the phone is in Junior, else nothing.
 */
export function stayAction(inJunior: boolean, page: StayPage): 'remember' | 'back' | 'none' {
  if (page.junior) return 'remember';
  if (inJunior && !mayStay(page)) return 'back';
  return 'none';
}
