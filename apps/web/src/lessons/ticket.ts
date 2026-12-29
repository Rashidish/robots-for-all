// A lesson as a build ticket (app pages revamp v1.1, docs/design/revamp A3): its picture from the
// gold line-art set and its journey. A lesson's own `art` and `journey` fields win; until it has a
// journey the ticket shows its level's name in capitals (never the title).
import type { LineArtName } from '../line-art-names';

export interface TicketFacts {
  id: string;
  phase: number;
  mechanism: string;
  machines: readonly string[];
  world: string | null;
  hardware: string;
  art?: LineArtName | null | undefined;
}

export function ticketArt(l: TicketFacts): LineArtName {
  if (l.art) return l.art;
  if (/(^|-)car(-|$)/.test(l.id)) return 'car';
  if (l.world) return 'follower';
  if (/gear/.test(l.mechanism) || l.machines.some((m) => /gear/.test(m))) return 'gears';
  if (l.phase >= 2 && l.hardware !== 'none') return 'follower';
  return 'mpho';
}

/** The ticket's journey: the lesson's own, or its level's name in capitals. */
export function ticketJourney(journey: string | null | undefined, levelName: string): string {
  return journey?.trim() || levelName.toLocaleUpperCase('en');
}

/** The "what you need" line: the lesson's first two parts, without their notes in brackets. */
export function needLine(items: readonly string[], lang = 'en'): string {
  const first = items
    .slice(0, 2)
    .map((s) => s.replace(/\s*\([^)]*\)/g, '').trim())
    .filter(Boolean);
  if (first.length === 0) return '';
  // South African English has no comma before "and" (en-GB style).
  const locale = lang === 'en' ? 'en-GB' : lang;
  const list = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(first);
  return list.charAt(0).toLocaleUpperCase(locale) + list.slice(1);
}
