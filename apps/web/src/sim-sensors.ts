// The on-screen micro:bit's own sensors (M3 spec step 4; electronics lab EL-28): the controls the
// code editor and the electronics lab show while a program runs, and tilting the phone itself
// for the accelerometer. Pure, so it can be tested without a browser.

export interface RangeSensor {
  id: string;
  type: 'range';
  min: number;
  max: number;
  value: number;
  unit?: string;
}
export interface EnumSensor {
  id: string;
  type: 'enum';
  choices: string[];
  value: string;
}
export type Sensor = RangeSensor | EnumSensor;

/** Sensors we offer controls for, in MakeCode's order, with their label keys. */
export const SENSORS: ReadonlyArray<readonly [string, string]> = [
  ['lightLevel', 'sim_light'],
  ['temperature', 'sim_temperature'],
  ['soundLevel', 'sim_sound'],
  ['accelerometerX', 'sim_tilt_x'],
  ['accelerometerY', 'sim_tilt_y'],
  ['accelerometerZ', 'sim_tilt_z'],
  ['compassHeading', 'sim_compass']
];

/** Gesture buttons, like MakeCode's SHAKE button: the gesture happens, then ends. */
export const GESTURES: ReadonlyArray<readonly [string, string]> = [
  ['shake', 'gesture_shake'],
  ['up', 'gesture_logo_up'],
  ['down', 'gesture_logo_down'],
  ['face up', 'gesture_face_up'],
  ['face down', 'gesture_face_down'],
  ['left', 'gesture_tilt_left'],
  ['right', 'gesture_tilt_right'],
  ['freefall', 'gesture_free_fall']
];

/** The sensors the simulator says it has (its "ready" message), in our order. */
export function sensorsFrom(state: unknown): Sensor[] {
  if (typeof state !== 'object' || state === null) return [];
  const all = state as Record<string, unknown>;
  return SENSORS.map(([id]) => all[id]).filter(
    (s): s is Sensor =>
      typeof s === 'object' &&
      s !== null &&
      ((s as Sensor).type === 'range' || (s as Sensor).type === 'enum')
  );
}

/** One gravity on the micro:bit's accelerometer, in milli-g. */
const ONE_G = 1024;

/**
 * The accelerometer readings for a phone held at this angle (DeviceOrientationEvent: beta tips
 * it forward and back, gamma left and right, in degrees). Flat and face up reads x 0, y 0,
 * z −1024, as a real micro:bit lying on a table does.
 */
export function tiltValues(
  beta: number,
  gamma: number
): { accelerometerX: number; accelerometerY: number; accelerometerZ: number } {
  const b = (beta * Math.PI) / 180;
  const g = (gamma * Math.PI) / 180;
  const round = (v: number) => Math.round(v) || 0; // no −0
  return {
    accelerometerX: round(ONE_G * Math.sin(g)),
    accelerometerY: round(ONE_G * Math.sin(b)),
    accelerometerZ: round(-ONE_G * Math.cos(b) * Math.cos(g))
  };
}

/** A value kept inside a range sensor's limits. */
export const clampTo = (s: RangeSensor, v: number): number => Math.min(s.max, Math.max(s.min, v));
