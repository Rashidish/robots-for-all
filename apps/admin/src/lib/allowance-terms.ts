// Configuration → Modules → Limits → Term dates (allowances AL-8, migration 0563): reading the
// owner's list of the days terms start, and the words for a list already set.

/** The most term starts one list holds (a few years ahead). */
export const MAX_TERM_STARTS = 40;

export interface TermsDraft {
  starts: string[];
  windowDays: number;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day written as YYYY-MM-DD. */
export function isDay(s: string): boolean {
  const m = DAY.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s;
}

/**
 * The days terms start, one per line or separated by commas or spaces, and the days from each
 * start a class may move grade (1 to 60, 14 if left empty). Sorted, without repeats.
 */
export function readTerms(
  startsText: string,
  windowText: string
): TermsDraft | { problem: string } {
  const parts = startsText
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0)
    return { problem: 'Give at least one day a term starts, or clear the dates.' };
  const bad = parts.find((p) => !isDay(p));
  if (bad) return { problem: `“${bad.slice(0, 20)}” isn’t a day: write it as 2027-01-13.` };
  const starts = [...new Set(parts)].sort();
  if (starts.length > MAX_TERM_STARTS)
    return { problem: `At most ${MAX_TERM_STARTS} term starts.` };
  const w = windowText.trim() === '' ? 14 : Number(windowText.trim());
  if (!Number.isInteger(w) || w < 1 || w > 60)
    return { problem: 'A class may move in the first 1 to 60 days of a term.' };
  return { starts, windowDays: w };
}

/** "13 January 2027, 7 April 2027 (first 14 days)" for a list set. */
export function termsWords(starts: string[], windowDays: number): string {
  const day = (s: string) =>
    new Date(`${s}T00:00:00Z`).toLocaleDateString('en-ZA', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    });
  return `${starts.map(day).join(', ')} (first ${windowDays} ${windowDays === 1 ? 'day' : 'days'})`;
}
