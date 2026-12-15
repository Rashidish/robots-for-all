// Try it on the page (machines spec §14, TI-4 to TI-7): what each level shows, the words' keys,
// the drawing's frame and the CSV. Pure, so it is tested without a browser; the engine is
// packages/sim/src/tryit.ts.
import {
  frameAt,
  KIND_DEFS,
  type Kind,
  type Machine,
  type Prediction,
  type Shape
} from '../../../../packages/sim/src/tryit';

export type Level = 'junior' | 'middle' | 'senior';
export const LEVELS: readonly Level[] = ['junior', 'middle', 'senior'];
export const LEVEL_KEY = 'rfa-tryit-level';

const DIGITS: Record<string, string> = { '1': 'one', '2': 'two', '3': 'three', '4': 'four' };
/** "t1" → "tryit_s_t_one", "outputRpm" → "tryit_m_output_rpm" (keys take no digits). */
export const sliderKey = (id: string): string =>
  `tryit_s_${id.replace(/(\d)/g, (d) => `_${DIGITS[d] ?? d}`)}`;
export const measureKey = (id: string): string =>
  `tryit_m_${id.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`;
export const machineKey = (kind: Kind): string => `tryit_machine_${kind.replace(/-/g, '_')}`;
export const questionKey = (p: Prediction): string => `tryit_q_${p.replace(/-/g, '_')}`;
/** The words for an answer; "same" means same speed when the question is about speed. */
export const answerKey = (p: Prediction, answer: string): string =>
  p === 'speed' && answer === 'same' ? 'tryit_a_same_speed' : `tryit_a_${answer}`;

/** Measures that are yes or no (1 or 0). */
const YES_NO = new Set(['sameWay', 'turnsFully', 'moving', 'holds']);

/** Which measures each level shows (TI-4): Junior none, Grades 4–7 the main few, 8+ all. */
const MIDDLE: Record<Kind, string[]> = {
  'gear-train': ['outputRpm', 'sameWay'],
  'crank-slider': ['stroke'],
  'four-bar': ['turnsFully'],
  cam: ['rise'],
  pulley: ['outputRpm', 'sameWay'],
  geneva: ['index', 'stepAngle'],
  'geared-crank': ['crankRpm', 'stroke'],
  rack: ['travelPerTurn'],
  worm: ['outputRpm'],
  planetary: ['ratio', 'outputRpm'],
  ratchet: ['teethPerSwing', 'outputRpm'],
  lever: ['push'],
  'wheel-axle': ['push'],
  scissor: ['liftRange'],
  'u-joint': ['minRpm', 'maxRpm'],
  flywheel: ['wobble', 'coastTurns'],
  spring: ['stretch', 'amplitude'],
  damper: ['amplitude'],
  bearing: ['spinSeconds'],
  bushing: ['spinSeconds'],
  'thrust-washer': ['push'],
  collar: ['holds'],
  key: ['holds'],
  thread: ['turnsPerCm']
};

export interface MeasureLine {
  id: string;
  key: string;
  /** The value as shown: a number, or "yes"/"no" (as a words key). */
  value: string;
  yesNo: boolean;
}

export function measureLines(
  kind: Kind,
  level: Level,
  measures: Record<string, number>
): MeasureLine[] {
  if (level === 'junior') return [];
  const ids = level === 'middle' ? MIDDLE[kind] : Object.keys(measures);
  return ids
    .filter((id) => id in measures)
    .map((id) => {
      const v = measures[id] ?? 0;
      const yesNo = YES_NO.has(id);
      return {
        id,
        key: measureKey(id),
        yesNo,
        value: yesNo ? (v === 1 ? 'tryit_yes' : 'tryit_no') : formatNumber(v, level)
      };
    });
}

/** Grades 4–7 see whole numbers (TI-4); 8+ up to two decimals. */
export function formatNumber(v: number, level: Level): string {
  if (level === 'middle') return String(Math.round(v));
  return String(Math.round(v * 100) / 100);
}

/** Whole "turns n times for 1" for gears and pulleys at Grades 4–7 (null when not whole). */
export function turnsForOne(measures: Record<string, number>): number | null {
  const r = measures['ratio'];
  if (r === undefined) return null;
  return Math.abs(r - Math.round(r)) < 0.01 && Math.round(r) >= 1 ? Math.round(r) : null;
}

/** The measure the 8+ graph follows, for machines whose numbers change as they turn. */
export const GRAPH: Partial<Record<Kind, string>> = {
  'crank-slider': 'position',
  'four-bar': 'rockerAngle',
  cam: 'lift',
  geneva: 'steps',
  'geared-crank': 'position',
  rack: 'travelled',
  ratchet: 'wheelAngle',
  lever: 'loadHeight',
  'wheel-axle': 'lifted',
  scissor: 'height',
  'u-joint': 'speedNow',
  flywheel: 'flywheelRpm',
  spring: 'bob',
  damper: 'bob',
  bearing: 'wheelRpm',
  bushing: 'wheelRpm',
  key: 'lifted',
  thread: 'travelled'
};

/** The moving joint whose path is drawn at 8+. */
export const TRAIL: Partial<Record<Kind, string>> = {
  'crank-slider': 'slider-joint',
  'four-bar': 'c',
  cam: 'push-rod',
  geneva: 'drive-peg',
  'geared-crank': 'slider-joint',
  ratchet: 'arm-end',
  lever: 'effort-end',
  scissor: 'top',
  flywheel: 'rim-mark'
};

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Points a shape covers, for the frame around the drawing. */
function extent(s: Shape): Array<[number, number]> {
  switch (s.type) {
    case 'gear':
    case 'disc':
    case 'slotted': {
      const r = s.type === 'gear' ? s.r + 2 : s.r; // teeth stand out about one module
      return [
        [s.x - r, s.y - r],
        [s.x + r, s.y + r]
      ];
    }
    case 'bar':
      return [
        [s.x1, s.y1],
        [s.x2, s.y2]
      ];
    case 'block':
      return [
        [s.x, s.y],
        [s.x + s.w, s.y + s.h]
      ];
    case 'joint':
      return [
        [s.x - 4, s.y - 4],
        [s.x + 4, s.y + 4]
      ];
  }
}

/**
 * A frame that holds the machine wherever it goes: the machine is sampled over enough input
 * turns for its slowest part to go once round, with a margin.
 */
export function frameBox(machine: Machine, values: Record<string, number>): Box {
  const rpm = values['rpm'] || 1;
  const slow = Math.max(1, Math.min(8, (values['t2'] ?? 1) / (values['t1'] ?? 1)));
  const seconds = (60 / rpm) * slow;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i <= 96; i++) {
    for (const s of frameAt(machine.kind, values, (seconds * i) / 96).shapes) {
      for (const [x, y] of extent(s)) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
  }
  if (!Number.isFinite(x0)) return { x: -50, y: -50, w: 100, h: 100 };
  const m = 10;
  return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
}

/** A gear's outline with its teeth (a tooth every 360/teeth degrees), as an SVG path. */
export function gearPath(r: number, teeth: number): string {
  const out = r + 2;
  const inner = r - 2;
  const pts: string[] = [];
  const step = (2 * Math.PI) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    for (const [frac, rad] of [
      [0, inner],
      [0.15, out],
      [0.5, out],
      [0.65, inner]
    ] as const) {
      const t = a + frac * step;
      pts.push(`${(rad * Math.cos(t)).toFixed(2)},${(rad * Math.sin(t)).toFixed(2)}`);
    }
  }
  return `M${pts.join('L')}Z`;
}

/** Where each tooth sits in gearPath: centred this far (in teeth) past the start angle. */
const TOOTH_CENTRE = 0.325;

/**
 * Turns (degrees) to add to each gear in a row so their teeth interlock where they meet: gear 1
 * has a tooth at its right (0°); each next gear has a gap at its left (180°) where the gear
 * before has a tooth, and a tooth where it has a gap. Rolling keeps them interlocked after.
 */
export function meshOffsets(teeth: number[]): number[] {
  const out: number[] = [];
  let centre = 0; // a tooth centre of the gear before, in radians
  let prevStep = 1;
  teeth.forEach((n, i) => {
    const step = (2 * Math.PI) / n;
    let c = 0;
    if (i > 0) {
      // Is the gear before showing a tooth or a gap at its right (0°)?
      const f = ((((0 - centre) / prevStep) % 1) + 1) % 1;
      const toothThere = f < 0.25 || f > 0.75;
      c = Math.PI + (toothThere ? step / 2 : 0);
    }
    out.push(((c - TOOTH_CENTRE * step) * 180) / Math.PI);
    centre = c;
    prevStep = step;
  });
  return out;
}

/** At most this many rows in a saved CSV, so the phone doesn't fill. */
export const CSV_ROWS = 2000;

/** The recorded numbers as CSV: seconds, then each measure (TI-4, like the lab's serial log). */
export function tryItCsv(
  rows: Array<{ t: number; m: Record<string, number> }>,
  ids: string[],
  heads: { seconds: string; labels: Record<string, string> }
): string {
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const head = [heads.seconds, ...ids.map((id) => heads.labels[id] ?? id)].map(cell).join(',');
  const body = rows
    .slice(-CSV_ROWS)
    .map((r) => [String(Math.round(r.t * 1000) / 1000), ...ids.map((id) => String(r.m[id] ?? ''))]);
  return [head, ...body.map((cells) => cells.join(','))].join('\n') + '\n';
}

/** The change a prediction is about, in words keys: bigger, smaller, on or off. */
export function changeKey(machine: Machine): string | null {
  const c = machine.change;
  if (!c) return null;
  const s = machine.sliders.find((x) => x.id === c.slider);
  if (!s) return null;
  if (KIND_DEFS[machine.kind].params.find((p) => p.id === s.id)?.unit === 'switch')
    return c.to === 1 ? 'tryit_change_on' : 'tryit_change_off';
  return c.to > s.value ? 'tryit_change_more' : 'tryit_change_less';
}

/** A speed arrow: where it starts, and how far it points (mm on the drawing). */
export interface Arrow {
  id: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** How long an arrow's speed carries it: an arrow is the distance moved in this many seconds. */
const ARROW_SECONDS = 0.25;
const ARROW_MAX = 60;
const ARROW_MIN = 2;

/**
 * Speed arrows for Grades 8+ (TI-4): one on each moving joint and slider, and one on the rim of
 * each turning part, worked out from two frames a moment apart. Long arrows are cut to fit; a
 * part that is still gets none.
 */
export function speedArrows(
  kind: Kind,
  values: Record<string, number>,
  seconds: number,
  dt = 0.02
): Arrow[] {
  const a = frameAt(kind, values, seconds);
  const b = frameAt(kind, values, seconds + dt);
  if (a.lock || b.lock) return [];
  const later = new Map(b.shapes.map((s) => [s.id, s]));
  const out: Arrow[] = [];
  const push = (id: string, x: number, y: number, vx: number, vy: number) => {
    let dx = vx * ARROW_SECONDS;
    let dy = vy * ARROW_SECONDS;
    const len = Math.hypot(dx, dy);
    if (len < ARROW_MIN) return;
    if (len > ARROW_MAX) {
      dx *= ARROW_MAX / len;
      dy *= ARROW_MAX / len;
    }
    out.push({ id, x, y, dx, dy });
  };
  for (const s of a.shapes) {
    const n = later.get(s.id);
    if (!n || n.type !== s.type) continue;
    if (s.type === 'joint' && n.type === 'joint' && !s.fixed) {
      push(s.id, s.x, s.y, (n.x - s.x) / dt, (n.y - s.y) / dt);
    } else if (s.type === 'block' && n.type === 'block') {
      const cx = s.x + s.w / 2;
      const cy = s.y + s.h / 2;
      push(s.id, cx, cy, (n.x - s.x) / dt, (n.y - s.y) / dt);
    } else if (
      (s.type === 'gear' || s.type === 'disc' || s.type === 'slotted') &&
      (n.type === 'gear' || n.type === 'disc' || n.type === 'slotted')
    ) {
      // Degrees per second, the short way round; on screen a growing angle turns clockwise,
      // so the top of the rim moves right.
      const turn = ((((n.angle - s.angle) % 360) + 540) % 360) - 180;
      const w = (turn / dt) * (Math.PI / 180);
      // Just above the rim, clear of the teeth.
      push(s.id, s.x, s.y - s.r - 4, w * s.r, 0);
    }
  }
  return out;
}
