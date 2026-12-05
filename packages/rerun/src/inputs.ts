// What the learner did to the on-screen micro:bit during a run (CPT-2b): buttons, touch pins,
// sensor sliders and gestures, each with the world time it happened at. The editor keeps them
// with the run, the entry carries them, and a rerun plays them back at the same times, so a
// program that waits for button A runs the same on the server. Nothing here says who pressed.

/** [ms on the world's clock, what, value]. Buttons and pins: 1 down, 0 up. Gesture: its name. */
export type RunInput = [number, InputId, number | string];

export const BUTTONS = ['buttonA', 'buttonB'] as const;
export const TOUCH_PINS = ['pin0', 'pin1', 'pin2', 'pinLogo'] as const;
/** Sensor sliders, with the range the on-screen micro:bit allows. */
export const SLIDERS: Record<string, [number, number]> = {
  lightLevel: [0, 255],
  temperature: [-5, 50],
  soundLevel: [0, 255],
  accelerometerX: [-8000, 8000],
  accelerometerY: [-8000, 8000],
  accelerometerZ: [-8000, 8000],
  compassHeading: [0, 360]
};
export const GESTURES = [
  'none',
  'up',
  'down',
  'left',
  'right',
  'face up',
  'face down',
  'freefall',
  '3g',
  '6g',
  '8g',
  'shake'
] as const;

export type InputId =
  (typeof BUTTONS)[number] | (typeof TOUCH_PINS)[number] | keyof typeof SLIDERS | 'gesture';

/** Most inputs kept for one run (a learner tapping for ten minutes stops being kept). */
export const MAX_INPUTS = 2000;

const isButtonOrPin = (id: string) =>
  (BUTTONS as readonly string[]).includes(id) || (TOUCH_PINS as readonly string[]).includes(id);

/** One input, checked: a known id with a value it can take. */
export function isInput(id: unknown, value: unknown): id is InputId {
  if (typeof id !== 'string') return false;
  if (isButtonOrPin(id)) return value === 0 || value === 1;
  if (id === 'gesture') return (GESTURES as readonly string[]).includes(value as string);
  const range = SLIDERS[id];
  return (
    range !== undefined &&
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= range[0] &&
    value <= range[1]
  );
}

/** The inputs, checked: times whole, in order and inside the run. Null if not; [] if absent. */
export function checkInputs(raw: unknown, maxMs: number): RunInput[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_INPUTS) return null;
  const out: RunInput[] = [];
  let last = 0;
  for (const x of raw as unknown[]) {
    if (!Array.isArray(x) || x.length !== 3) return null;
    const [ms, id, value] = x as [unknown, unknown, unknown];
    if (typeof ms !== 'number' || !Number.isInteger(ms) || ms < last || ms > maxMs) return null;
    if (!isInput(id, value)) return null;
    out.push([ms, id, value as number | string]);
    last = ms;
  }
  return out;
}

/** The firmware's number for each gesture (the simulator's conversions). */
export const GESTURE_CODES: Record<string, number> = {
  none: 0,
  up: 1,
  down: 2,
  left: 3,
  right: 4,
  'face up': 5,
  'face down': 6,
  freefall: 7,
  '3g': 8,
  '6g': 9,
  '8g': 10,
  shake: 11
};
