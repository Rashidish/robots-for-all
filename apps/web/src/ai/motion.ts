// The phone's own motion sensor for the movement trainer (docs/specs/ai-lab.md AI-7): readings
// turned into the micro:bit's units and way round (milli-g; lying face up, z is -1000), taken
// every 20 ms like rfa_ai.py, so a model trained on the phone also runs on the micro:bit.
// Half a second of readings becomes the movement's six numbers (motionFeatures).
import { MOTION_PAUSE_MS, MOTION_WINDOW, motionFeatures } from '../../../../packages/blocks/src/ai';

export type Reading = readonly [number, number, number];

const G = 9.80665;

/** A phone reading (m/s², gravity included) in micro:bit units: Android's way round, flipped. */
export function toMicrobit(x: number, y: number, z: number): Reading {
  // + 0 turns -0 into 0.
  const mg = (v: number) => Math.round((-v * 1000) / G) + 0;
  return [mg(x), mg(y), mg(z)];
}

/** Keeps the last half second of readings, one every 20 ms, as the micro:bit does. */
export class MotionWindow {
  private readings: Reading[] = [];
  private last = -Infinity;

  /** Adds a reading taken at `ms`; false when it came too soon after the last one. */
  add(reading: Reading, ms: number): boolean {
    if (ms - this.last < MOTION_PAUSE_MS) return false;
    this.last = ms;
    this.readings.push(reading);
    if (this.readings.length > MOTION_WINDOW) this.readings.shift();
    return true;
  }

  get full(): boolean {
    return this.readings.length === MOTION_WINDOW;
  }

  /** The movement's six numbers, or null until there is half a second of readings. */
  features(): number[] | null {
    return this.full ? motionFeatures(this.readings) : null;
  }

  clear(): void {
    this.readings = [];
    this.last = -Infinity;
  }
}
