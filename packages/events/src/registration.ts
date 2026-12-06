// Registration rules shared by the site, the back office's dry run and the database tests
// (event builder EV-10 to EV-12): which category a team plays in, and whether it may start.
import type { CATEGORY_IDS, CONSENT_KINDS } from './blocks';

export interface CategorySettings {
  by: 'birth_year' | 'age';
  ranges: { id: (typeof CATEGORY_IDS)[number]; from: number; to: number }[];
}

/** Age on 31 December of the event's year (EV-11: "by age" means this, so a year is one age). */
export const ageInYear = (birthYear: number, eventYear: number): number => eventYear - birthYear;

/**
 * A team's category: its oldest member's birth year (or age) decides (EV-11). Null when no range
 * fits, or the team has no birth years: such a team can't register in this event.
 */
export function categoryOf(
  birthYears: readonly number[],
  s: CategorySettings,
  eventYear: number
): CategorySettings['ranges'][number]['id'] | null {
  if (birthYears.length === 0) return null;
  const oldest = Math.min(...birthYears);
  const value = s.by === 'birth_year' ? oldest : ageInYear(oldest, eventYear);
  return s.ranges.find((r) => value >= r.from && value <= r.to)?.id ?? null;
}

/** Birth years that fall in a category (for forms and the dry run), oldest first. */
export function yearsOf(
  range: CategorySettings['ranges'][number],
  by: CategorySettings['by'],
  eventYear: number
): number[] {
  const [first, last] =
    by === 'birth_year' ? [range.from, range.to] : [eventYear - range.to, eventYear - range.from];
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

export type ConsentKind = (typeof CONSENT_KINDS)[number];

/** A participant is a child (a parent consents) when under 18 on 31 December of the event's year. */
export const isChild = (birthYear: number | null, eventYear: number): boolean =>
  birthYear === null || ageInYear(birthYear, eventYear) < 18;

/**
 * The consents a team still needs before it can start (EV-12): for each member, every kind the
 * template asks that isn't recorded at the current wording version.
 */
export function missingConsents(
  members: readonly { id: string; consents: readonly { kind: ConsentKind; version: number }[] }[],
  kinds: readonly ConsentKind[],
  version: number
): { member: string; kind: ConsentKind }[] {
  return members.flatMap((m) =>
    kinds
      .filter((k) => !m.consents.some((c) => c.kind === k && c.version === version))
      .map((kind) => ({ member: m.id, kind }))
  );
}
