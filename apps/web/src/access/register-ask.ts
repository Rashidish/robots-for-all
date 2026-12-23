// Registration-only areas ask to register in the same words as Register free to keep going
// (access and profile AP-3, AP-4; AP-a2c). While the site switch access_tiers is on (or on the
// drafts site with the owner's preview flag), a signed-out visitor to an area that needs
// registration sees the try gate's two ways in, learner and adult; with the switch off each area
// keeps its own sign-in line. Read from the phone only; nothing is kept or sent.
import { gateRuns } from './tiers';

/**
 * The switch comes with the page's words (access/register-labels.ts), so the areas' code doesn't
 * load the site settings (size budgets).
 */
export const SWITCH_LABEL = 'register_ask_switch';

/** Do registration-only areas show the register ask on this phone? */
export function registerAsks(
  t: (key: string) => string,
  drafts: boolean = __RFA_SHOW_DRAFTS__
): boolean {
  const switchOn = t(SWITCH_LABEL) === 'on';
  let local: Storage | null = null;
  try {
    local = localStorage;
  } catch {
    // Storage blocked: only the switch counts.
  }
  return gateRuns(switchOn, drafts, local);
}

/** Which ways in an area offers: both, or only the adult's (certificates) or the learner's. */
export type RegisterWays = 'both' | 'adult' | 'learner';
