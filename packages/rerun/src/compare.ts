// Competitions CP-5a (owner, 2026-12-05): the recorded run is scored; a rerun of the program checks
// it. They match when the robot calls are the same, in the same order, with the same values, and
// each call's time is within the tolerance (5% of its time or 100 ms, whichever is larger).
// Only calls that change the robot count: a program that polls a button and says "stop" every
// loop makes as many calls as it has loops, and a phone's loops are a little slower than the
// rerun's, but the robot does the same thing.
import type { CallRecord } from '../../sim/src/index';

/** One step of the world is 20 ms. */
export const STEP_MS = 20;

export interface Tolerance {
  /** A call may be this share of its own time early or late (0.05 is 5%). */
  share: number;
  /** ...or this many milliseconds, whichever is larger. */
  ms: number;
}

export const DEFAULT_TOLERANCE: Tolerance = { share: 0.05, ms: 100 };

/** How a rerun compared with the recorded run, kept with the entry for organisers and appeals. */
export type RerunCheck =
  | { result: 'match'; /** Calls that changed the robot. */ calls: number }
  | {
      result: 'mismatch';
      /** Position of the first difference among the calls that change the robot (0 is the first). */
      at: number;
      why: 'call' | 'time' | 'missing' | 'extra';
      recorded: CallRecord | null;
      rerun: CallRecord | null;
    };

/**
 * The calls that change the robot (its motors or its pen), in order: a call that repeats what the
 * robot is already doing is left out. Both runs start from a stopped robot with its pen up.
 */
export function changingCalls(calls: readonly CallRecord[]): CallRecord[] {
  let left = 0;
  let right = 0;
  let pen = 0;
  const out: CallRecord[] = [];
  for (const c of calls) {
    let changes: boolean;
    if (c.call === 'motor_left') {
      changes = c.value !== left;
      left = c.value;
    } else if (c.call === 'motor_right') {
      changes = c.value !== right;
      right = c.value;
    } else if (c.call === 'stop') {
      changes = left !== 0 || right !== 0;
      left = 0;
      right = 0;
    } else {
      changes = c.value !== pen;
      pen = c.value;
    }
    if (changes) out.push(c);
  }
  return out;
}

/** Compares the rerun's calls with the recorded ones (both in arrival order). */
export function compareCalls(
  recorded: readonly CallRecord[],
  rerun: readonly CallRecord[],
  tolerance: Tolerance = DEFAULT_TOLERANCE
): RerunCheck {
  recorded = changingCalls(recorded);
  rerun = changingCalls(rerun);
  const n = Math.max(recorded.length, rerun.length);
  for (let i = 0; i < n; i++) {
    const a = recorded[i] ?? null;
    const b = rerun[i] ?? null;
    if (!a || !b) {
      return { result: 'mismatch', at: i, why: a ? 'missing' : 'extra', recorded: a, rerun: b };
    }
    if (a.call !== b.call || a.value !== b.value) {
      return { result: 'mismatch', at: i, why: 'call', recorded: a, rerun: b };
    }
    const at = a.step * STEP_MS;
    const allowed = Math.max(tolerance.ms, tolerance.share * at);
    if (Math.abs(b.step * STEP_MS - at) > allowed) {
      return { result: 'mismatch', at: i, why: 'time', recorded: a, rerun: b };
    }
  }
  return { result: 'match', calls: recorded.length };
}
