// A lesson as a build ticket (all pages revamp APR-13, APR-14): which picture of the gold
// line-art set fits it, from the lesson's own facts (no new field to fill in).
import type { LineArtName } from '../line-art';

export interface TicketFacts {
  id: string;
  phase: number;
  mechanism: string;
  machines: readonly string[];
  world: string | null;
  hardware: string;
}

export function ticketArt(l: TicketFacts): LineArtName {
  if (/(^|-)car(-|$)/.test(l.id)) return 'car';
  if (l.world) return 'line-follower';
  if (/gear/.test(l.mechanism) || l.machines.some((m) => /gear/.test(m))) return 'gears';
  if (l.phase >= 2 && l.hardware !== 'none') return 'line-follower';
  return 'mpho';
}
