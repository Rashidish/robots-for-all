// The program part of a hand-in (submissions spec §3.1): the version history the editor keeps on
// the phone, the simulator run check, and the code file handed in. Small and free of Blockly, so
// the hand-in page stays light (§9: under 60 KB before the camera opens).

/** One saved version of a lesson's program: when, and its MicroPython. */
export interface Version {
  at: number;
  code: string;
}

/** The simulator run check: did the program run without an error (§3.1)? */
export interface RunCheck {
  at: number;
  ok: boolean;
}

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

/** How long a program must run without an error to count as "runs". */
export const RUNS_AFTER_MS = 3000;
const TRACEBACK = /Traceback \(most recent call last\)/;

/** The run check from what the simulator printed so far: runs, does not run, or not yet known. */
export function runVerdict(serial: string, msSinceStart: number): boolean | null {
  if (TRACEBACK.test(serial)) return false;
  return msSinceStart >= RUNS_AFTER_MS ? true : null;
}

/** What the editor leaves for the hand-in page when the learner taps Hand in. */
export interface Draft {
  lesson: string;
  name: string;
  /** The program file (.rfa.json text), as Save to file makes it. */
  file: string;
  history: Version[];
  ran: RunCheck | null;
  savedAt: number;
}

export const DRAFT_KEY = (lesson: string) => `rfa-hand-in-${lesson}`;
/** The largest file the files service takes (ADR-0023). */
export const MAX_CODE_BYTES = 204_800;

/**
 * The code file handed in: the program, its versions and the run check, as JSON. Older versions
 * are dropped (keeping the first) until it fits the files service's limit.
 */
export function codeFile(d: Draft): string {
  let history = d.history;
  for (;;) {
    const text = JSON.stringify({
      format: 'robot-for-all-hand-in',
      version: 1,
      lesson: d.lesson,
      program: JSON.parse(d.file) as unknown,
      history,
      ran: d.ran
    });
    if (new TextEncoder().encode(text).length <= MAX_CODE_BYTES || history.length <= 1) return text;
    history = [history[0] as Version, ...history.slice(2)];
  }
}

export function readDraft(storage: Pick<Storage, 'getItem'> | undefined, lesson: string) {
  try {
    const raw = storage?.getItem(DRAFT_KEY(lesson));
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    return d.lesson === lesson && typeof d.file === 'string' && Array.isArray(d.history) ? d : null;
  } catch {
    return null;
  }
}

export function writeDraft(storage: Pick<Storage, 'setItem'> | undefined, d: Draft): boolean {
  try {
    storage?.setItem(DRAFT_KEY(d.lesson), JSON.stringify(d));
    return Boolean(storage);
  } catch {
    return false;
  }
}
