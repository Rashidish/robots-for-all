// The gate's browser part (access and profile AP-4), shared by Register free to keep going
// (TryGate), the Junior tab's picture gate on Junior lessons (JuniorTryGate, AP-a2b1) and on
// Junior missions and stories (JuniorTryPanel, AP-a2b2): while nobody is registered on this
// phone, the gate shows. Read from the phone only, so it works offline; nothing is kept or sent.
import { adultKept, gateRuns, registeredHere } from './tiers';
import { liveSessionCount } from '../learner/session-count';
import { passOpen } from './evaluation-open';

/**
 * Does the gate lock this phone: the switch is on (or the drafts site's preview flag is set) and
 * nobody is registered here?
 */
export async function gateLocks(switchOn: boolean, drafts: boolean): Promise<boolean> {
  let local: Storage | null = null;
  try {
    local = localStorage;
  } catch {
    // Storage blocked: no adult session can be read; learners' sessions are asked below.
  }
  if (!gateRuns(switchOn, drafts, local)) return false;
  // An evaluation pass (AP-10) opens everything, read-only.
  if (passOpen(local)) return false;
  const registered = await registeredHere({
    adult: () => adultKept(local),
    learners: () => liveSessionCount(Date.now() / 1000)
  });
  return !registered;
}

/**
 * Runs a page's gate: resolves true when it was shown (and everything after it on the page
 * hidden), false when the page stays whole.
 */
export async function runGate(gate: HTMLElement): Promise<boolean> {
  if (!(await gateLocks(gate.dataset['switch'] === 'on', gate.dataset['drafts'] === 'yes'))) {
    return false;
  }
  gate.hidden = false;
  let next = gate.nextElementSibling;
  while (next) {
    if (next instanceof HTMLElement && next.tagName !== 'SCRIPT' && next.tagName !== 'STYLE') {
      next.hidden = true;
      next.dataset['tryLocked'] = '';
    }
    next = next.nextElementSibling;
  }
  return true;
}

/** The grown-up's ways in (sign in, register free), each a link before the language. */
export interface GrownWay {
  href: string;
  label: string;
  testid: string;
}

/**
 * Puts the grown-up's ways in first in the Junior frame's held *For grown-ups* corner (JT-6), so
 * a child can't leave the Junior tab by a quick tap. Done once per page.
 */
export function addGrownWays(ways: readonly GrownWay[], doc: Document = document): void {
  const corner = doc.querySelector<HTMLElement>('[data-junior-frame] [data-grown]');
  if (!corner || corner.querySelector('[data-try-way]')) return;
  const items = ways.map((w) => {
    const li = doc.createElement('li');
    li.dataset['tryWay'] = '';
    const a = doc.createElement('a');
    a.href = w.href;
    a.textContent = w.label;
    a.dataset['testid'] = w.testid;
    li.append(a);
    return li;
  });
  corner.prepend(...items);
}
