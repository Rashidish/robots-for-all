// The Junior picture gate's set-up (access and profile AP-4, AP-a2b1, AP-a2b2), worked out on the
// server for a Junior tool's page (missions, stories): whether the gate may run (the access_tiers
// switch, or the drafts site with the owner's preview flag), its words, the grown-up's ways in and
// the two icons drawn here so the page doesn't ship every brand icon. The tool says the words in
// its own voice (the page's reviewed recordings, else the phone's). Null when the gate can't run.
import { localHref, m } from '../i18n';
import { featureOn } from '../site';
import type { GrownWay } from './gate-start';
import { TRY_LIMIT } from './tiers';

export interface JuniorGateSetup {
  switchOn: boolean;
  drafts: boolean;
  limit: number;
  words: { title: string; say: string; again: string; grownups: string };
  ways: GrownWay[];
}

export function juniorGateSetup(drafts: boolean): JuniorGateSetup | null {
  const switchOn = featureOn('access_tiers');
  if (!switchOn && !drafts) return null;
  return {
    switchOn,
    drafts,
    limit: TRY_LIMIT,
    words: {
      title: m.try_gate_junior_title(),
      say: m.try_gate_junior_say(),
      again: m.junior_say_again(),
      grownups: m.try_gate_junior_grownups({ count: TRY_LIMIT })
    },
    ways: [
      { href: localHref('/me/'), label: m.try_gate_signin(), testid: 'junior-try-signin' },
      { href: localHref('/account/'), label: m.try_gate_register(), testid: 'junior-try-register' }
    ]
  };
}
