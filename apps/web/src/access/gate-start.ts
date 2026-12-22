// The gate's browser part (access and profile AP-4), shared by Register free to keep going
// (TryGate) and the Junior tab's picture gate (JuniorTryGate, AP-a2b1): while nobody is
// registered on this phone, the gate shows and everything after it on the page is hidden. Read
// from the phone only, so it works offline; nothing is kept or sent.
import { adultKept, gateRuns, registeredHere } from './tiers';

/**
 * Runs the gate: resolves true when it was shown (nobody registered here), false when the page
 * stays whole (the switch is off, or someone is registered on this phone).
 */
export async function runGate(gate: HTMLElement): Promise<boolean> {
  let local: Storage | null = null;
  try {
    local = localStorage;
  } catch {
    // Storage blocked: no adult session can be read; learners' sessions are asked below.
  }
  if (!gateRuns(gate.dataset['switch'] === 'on', gate.dataset['drafts'] === 'yes', local)) {
    return false;
  }
  const { browserStore, liveSessions } = await import('../learner/sessions');
  const registered = await registeredHere({
    adult: () => adultKept(local),
    learners: async () => (await liveSessions(browserStore(), Date.now() / 1000)).length
  });
  if (registered) return false;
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
