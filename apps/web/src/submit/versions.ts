// The editor's side of a hand-in (submissions spec §3.1): the version history kept on the phone
// for a program opened from a lesson, and the draft left for the hand-in screen. Only the code
// editor uses it, so it lives in the editor's chunk.
import type { Draft, Version } from './program';

/** Most versions kept per program; the first is always kept, to show where the learner began. */
export const MAX_VERSIONS = 30;
/** Edits closer together than this replace the last version instead of adding one. */
export const VERSION_GAP_MS = 60_000;

/** The history with `code` added at `now`: unchanged code adds nothing. */
export function addVersion(history: readonly Version[], code: string, now: number): Version[] {
  const last = history.at(-1);
  if (last && last.code === code) return [...history];
  const next =
    last && history.length > 1 && now - last.at < VERSION_GAP_MS
      ? [...history.slice(0, -1), { at: now, code }]
      : [...history, { at: now, code }];
  return next.length > MAX_VERSIONS
    ? [next[0] as Version, ...next.slice(-(MAX_VERSIONS - 1))]
    : next;
}

/** Where the draft waits on the phone (read by program.ts's readDraft). */
const draftKey = (lesson: string) => `rfa-hand-in-${lesson}`;

export function writeDraft(storage: Pick<Storage, 'setItem'> | undefined, d: Draft): boolean {
  try {
    storage?.setItem(draftKey(d.lesson), JSON.stringify(d));
    return Boolean(storage);
  } catch {
    return false;
  }
}
