// Competitions CPT-4e (spec CP-29, CP-30): the micro:bit timing gate. The finish gate is plugged
// into the judge's phone or laptop by USB and prints each run's time as a line "time:<ms>"; the
// judge app reads those lines over WebUSB serial and puts the time in the run's time box, where
// the judge can still change it or use the stopwatch instead.

/** The longest run the gate reports: an hour, as the judge app accepts. */
export const MAX_GATE_MS = 3_600_000;
const LINE = /^\s*time\s*:\s*(\d{1,7}(?:\.\d+)?)\s*$/;

/**
 * Reads serial text as it arrives (in pieces): returns the times in the whole lines so far and
 * the unfinished end of the text to keep for next time. Other lines are ignored; a runaway line
 * without an end is dropped.
 */
export function readTimes(kept: string, chunk: string): { times: number[]; rest: string } {
  const lines = (kept + chunk).split(/\r?\n/);
  let rest = lines.pop() ?? '';
  if (rest.length > 200) rest = '';
  const times: number[] = [];
  for (const line of lines) {
    const m = LINE.exec(line);
    if (!m) continue;
    const ms = Math.round(Number(m[1]));
    if (ms > 0 && ms <= MAX_GATE_MS) times.push(ms);
  }
  return { times, rest };
}

/** Whether this browser can talk to a micro:bit over USB (Chrome or Edge on Android or a computer). */
export const canUseGate = (nav: { usb?: unknown } | undefined): boolean =>
  typeof nav?.usb === 'object' && nav.usb !== null;
