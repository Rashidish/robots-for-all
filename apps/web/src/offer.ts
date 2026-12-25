// What we offer (docs/specs/outcome-packages.md §7, OP-a2): the public list of the ladder and the
// outcome packages, named and described, never priced (§2.3). The words are in content/i18n as
// offer_<id>_…; the modules each package is built from live in the back office (migration 0461),
// which this public page never reads. OP-5 says "planned" until the Cyber books are final
// (outcome packages §5a): set `planned` to false then.
import type { IconName } from './brand-icons';

export type OfferTint = 't-courses' | 't-schools' | 't-sea' | 't-gold' | 't-clubs' | 't-junior';

export interface OfferPackage {
  /** OP-1 to OP-5, as in the spec. */
  id: 'op1' | 'op2' | 'op3' | 'op4' | 'op5';
  icon: IconName;
  tint: OfferTint;
  /** Shown with a Planned chip until it can be given to organisations. */
  planned: boolean;
}

/** The three tiers, in order (§3). */
export const OFFER_TIERS = ['starter', 'programme', 'events'] as const;
export type OfferTier = (typeof OFFER_TIERS)[number];

/** The outcome packages, the signature package first (§4, §5). */
export const OFFER_PACKAGES: readonly OfferPackage[] = [
  { id: 'op5', icon: 'cyber', tint: 't-gold', planned: true },
  { id: 'op1', icon: 'build', tint: 't-schools', planned: false },
  { id: 'op2', icon: 'teacher', tint: 't-courses', planned: false },
  { id: 'op3', icon: 'foundation', tint: 't-clubs', planned: false },
  { id: 'op4', icon: 'events', tint: 't-sea', planned: false }
];
