// The simulator run check (submissions spec §3.1): a program "runs" after 3 s on the on-screen
// micro:bit without a Python error. Only the simulator uses it, so it loads with the simulator.

/** How long a program must run without an error to count as "runs". */
export const RUNS_AFTER_MS = 3000;
const TRACEBACK = /Traceback \(most recent call last\)/;

/** The run check from what the simulator printed so far: runs, does not run, or not yet known. */
export function runVerdict(serial: string, msSinceStart: number): boolean | null {
  if (TRACEBACK.test(serial)) return false;
  return msSinceStart >= RUNS_AFTER_MS ? true : null;
}
