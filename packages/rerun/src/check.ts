// One entry's rerun check (CP-5a): rerun the program and compare its calls with the recorded
// ones. The same on the competition service and on the organiser's device, so a result means the
// same wherever it was made. What is kept (`detail`) holds no names: calls, positions and why.
import type { CallRecord, World } from '../../sim/src/index';
import { compareCalls, type Tolerance } from './compare';
import type { RunInput } from './inputs';
import { type Firmware, rerunProgram } from './rerun';
import { SIMULATOR_RFA_ROBOT_PY } from '../../robots/src/index';

export interface EntryToCheck {
  world: World;
  program: string;
  calls: readonly CallRecord[];
  inputs: readonly RunInput[];
  seed: number;
  /** Where the learner pressed Stop, if they did. */
  endMs?: number;
  tolerance: Tolerance;
  maxClockMoves?: number;
}

export interface EntryCheck {
  result: 'match' | 'mismatch' | 'not_rerun';
  detail: Record<string, unknown>;
}

/** Calls packed as the database keeps them: [step, call, value], call by its place here. */
export const CALL_CODES = ['motor_left', 'motor_right', 'stop', 'pen'] as const;

export function packCalls(calls: readonly CallRecord[]): [number, number, number][] {
  return calls.map((c) => [c.step, CALL_CODES.indexOf(c.call), c.value]);
}

export function unpackCalls(raw: unknown): CallRecord[] | null {
  if (!Array.isArray(raw)) return null;
  const out: CallRecord[] = [];
  for (const c of raw as unknown[]) {
    if (!Array.isArray(c) || c.length !== 3) return null;
    const [step, code, value] = c as unknown[];
    const call = CALL_CODES[code as number];
    if (typeof step !== 'number' || typeof value !== 'number' || !call) return null;
    out.push({ step, call, value });
  }
  return out;
}

/** True if a program drives the right motor; if not, it is a one-motor cart (M4 spec §2). */
export function usesRightMotor(mainPy: string): boolean {
  return /rfa_robot\.motor\(\s*["']right["']/.test(mainPy);
}

export async function checkEntry(fw: Firmware, e: EntryToCheck): Promise<EntryCheck> {
  const ran = await rerunProgram(fw, {
    world: e.world,
    files: { 'main.py': e.program, 'rfa_robot.py': SIMULATOR_RFA_ROBOT_PY },
    seed: e.seed,
    inputs: e.inputs,
    oneMotor: !usesRightMotor(e.program),
    ...(e.endMs === undefined ? {} : { endMs: e.endMs }),
    ...(e.maxClockMoves === undefined ? {} : { maxClockMoves: e.maxClockMoves })
  });
  if (ran.outcome === 'not_rerun') {
    return {
      result: 'not_rerun',
      detail: { why: ran.why, ...(ran.detail ? { error: ran.detail } : {}) }
    };
  }
  const c = compareCalls(e.calls, ran.calls, e.tolerance);
  return c.result === 'match'
    ? { result: 'match', detail: { calls: c.calls } }
    : {
        result: 'mismatch',
        detail: { at: c.at, why: c.why, recorded: c.recorded, rerun: c.rerun }
      };
}
