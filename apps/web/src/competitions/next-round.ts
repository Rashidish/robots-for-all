// Levels that feed the next one (event builder EV-90, EV-SF-d1; migration 0436): the rounds of a
// series, the rule for who goes through, and next-round invitations to teachers. The forms are
// checked here before the database checks them again.
import {
  MEDAL_BANDS,
  type MedalBand,
  NEXT_ROUND_LIMITS,
  type NextRoundRule,
  nextRoundRule
} from '../../../../packages/events/src/blocks';

export interface RoundInvite {
  id: string;
  name: string;
  category: string;
  band: MedalBand | null;
  /** Its place within its category, or null when the earlier round shows bands only. */
  place: number | null;
  status: 'invited' | 'accepted' | 'declined';
  from: string;
  school: string | null;
}
export interface Rounds {
  on: boolean;
  verified: boolean;
  rule: NextRoundRule | null;
  /** This event's one-time code for its next round's organiser, while it waits. */
  code: string | null;
  /** The next round this event feeds. */
  next: { link: string; name: string; organisation: string | null } | null;
  /** The earlier rounds that feed this event. */
  from: { link: string; name: string; organisation: string | null; published: boolean }[];
  invites: RoundInvite[];
}
export interface MyRoundInvite {
  id: string;
  name: string;
  category: string;
  band: MedalBand | null;
  place: number | null;
  status: 'invited' | 'accepted' | 'declined';
  class: string;
  from: string;
  event: string;
  event_name: string;
  closes_at: string;
  organisation: string | null;
  team: string | null;
  /** The team's members still in the class, who go through with it. */
  members: number;
}

/** A next-round code as typed: eight letters and digits, without spaces; null if it can't be. */
export function roundCode(input: string): string | null {
  const c = input.replace(/\s+/g, '').toUpperCase();
  return /^[BCDFGHJKLMNPQRSTVWXZ2-9]{8}$/.test(c) ? c : null;
}

/** The rule from the form: a band, or the top N per category; null when it isn't one. */
export function ruleFrom(by: string, band: string, n: string | number): NextRoundRule | null {
  const raw =
    by === 'band'
      ? { by, band }
      : by === 'top'
        ? { by, n: typeof n === 'number' ? n : Number(String(n).trim()) }
        : null;
  const parsed = nextRoundRule.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export { MEDAL_BANDS, NEXT_ROUND_LIMITS };
