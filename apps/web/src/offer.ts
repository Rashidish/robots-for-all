// What we offer (docs/specs/outcome-packages.md §7, OP-a2): the public list of the ladder and the
// outcome packages, named and described, never priced (§2.3). The words are in content/i18n as
// offer_<id>_…; the modules each package is built from live in the back office (migration 0461),
// which this public page never reads. OP-5 says "planned" until the Cyber books are final
// (outcome packages §5a): set `planned` to false then.
import type { IconName } from './brand-icons';

export type OfferTint = 't-courses' | 't-schools' | 't-sea' | 't-gold' | 't-clubs' | 't-junior';

export interface OfferPackage {
  /** OP-1 to OP-5 in the spec: club (OP-1), teachers, funder, fair, cyber (OP-5). */
  id: 'club' | 'teachers' | 'funder' | 'fair' | 'cyber';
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
  { id: 'cyber', icon: 'cyber', tint: 't-gold', planned: true },
  { id: 'club', icon: 'build', tint: 't-schools', planned: false },
  { id: 'teachers', icon: 'teacher', tint: 't-courses', planned: false },
  { id: 'funder', icon: 'foundation', tint: 't-clubs', planned: false },
  { id: 'fair', icon: 'events', tint: 't-sea', planned: false }
];
