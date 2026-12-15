// Drive it with code (machines spec TI-16): kept apart from the Try it engine so the Machines
// pages never load it; only the code editor's driven machine does.
import { frameAt, type Frame, type Kind } from './tryit';

/**
 * Drive it with code (machines spec TI-16): the simulated micro:bit's motor turns the machine's
 * input. Full speed (100%) is DRIVE_MAX_RPM turns a minute; reverse turns it backwards.
 */
export const DRIVE_MAX_RPM = 60;

/** Turns a minute of the input for a motor speed in percent (−100 to 100). */
export function driveRpm(percent: number): number {
  const p = Number.isFinite(percent) ? Math.max(-100, Math.min(100, percent)) : 0;
  return (p / 100) * DRIVE_MAX_RPM;
}

/** The machine after this many input turns (negative: turned backwards). */
export function frameAfterTurns(kind: Kind, v: Record<string, number>, turns: number): Frame {
  // At 60 turns a minute the input makes one turn a second, so seconds count turns.
  return frameAt(kind, { ...v, rpm: 60 }, turns);
}
