// The program part of a hand-in (submissions spec §3.1), for the hand-in screen: the draft the
// editor leaves and the code file handed in. Small and free of Blockly, so the hand-in page stays
// light (§9: under 60 KB before the camera opens). The editor's side is in versions.ts and the
// simulator's run check in run.ts; they share only types with this file, so no page loads code
// it doesn't use.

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

/** Where the draft waits on the phone (the same key as versions.ts writes). */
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
