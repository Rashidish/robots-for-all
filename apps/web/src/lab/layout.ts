// The lab's breadboard on a phone (electronics lab EL-2): the board stands upright, so its 30
// numbered rows run down the screen and fit at 360 px. Across each row: the top − and + rails,
// holes a–e, the gap, holes f–j, then the bottom + and − rails. A part is placed with one tap:
// its first leg goes in the tapped hole and its other legs in the rows below, in the same letter
// (so each leg is in its own row of five joined holes, as on a real board).
import { COLUMNS, netOf } from '../../../../packages/circuit/src/breadboard';
import type { Circuit, Part, PartProps } from '../../../../packages/circuit/src/model';
import { PARTS, type PartKind } from '../../../../packages/circuit/src/parts';

/** Distance between holes, in SVG units. */
export const PITCH = 20;
const MARGIN = 24;

/** Across the board: each hole letter or rail and where it sits, in pitches. */
const ACROSS: ReadonlyArray<readonly [string, number]> = [
  ['-t', 0],
  ['+t', 1],
  ['a', 2.5],
  ['b', 3.5],
  ['c', 4.5],
  ['d', 5.5],
  ['e', 6.5],
  ['f', 8],
  ['g', 9],
  ['h', 10],
  ['i', 11],
  ['j', 12],
  ['+b', 13.5],
  ['-b', 14.5]
];
const X = new Map(ACROSS);

export const BOARD = {
  width: MARGIN * 2 + 14.5 * PITCH,
  height: MARGIN * 2 + (COLUMNS - 1) * PITCH
} as const;

const HOLE = /^([a-j]|[+-][tb])(\d{1,2})$/;

/** Where a hole is drawn, or null for a point off the board. */
export function holeXY(hole: string): { x: number; y: number } | null {
  const m = HOLE.exec(hole);
  if (!m) return null;
  const across = X.get(m[1] ?? '');
  const row = Number(m[2]);
  if (across === undefined || row < 1 || row > COLUMNS) return null;
  return { x: MARGIN + across * PITCH, y: MARGIN + (row - 1) * PITCH };
}

/** Every hole, with where it's drawn. */
export function boardHoles(): Array<{ hole: string; x: number; y: number; rail: boolean }> {
  const out: Array<{ hole: string; x: number; y: number; rail: boolean }> = [];
  for (let row = 1; row <= COLUMNS; row += 1)
    for (const [name, across] of ACROSS)
      out.push({
        hole: `${name}${String(row)}`,
        x: MARGIN + across * PITCH,
        y: MARGIN + (row - 1) * PITCH,
        rail: name.length === 2
      });
  return out;
}

/** The rail lines: x position and whether it's a + rail. */
export const RAILS = ACROSS.filter(([n]) => n.length === 2).map(([n, a]) => ({
  name: n,
  plus: n.startsWith('+'),
  x: MARGIN + a * PITCH
}));

/** The parts in the tray (the micro:bit and motor driver joined with EL-c3). */
export const TRAY: readonly PartKind[] = [
  'battery',
  'resistor',
  'led',
  'switch',
  'button',
  'buzzer',
  'motor',
  'ldr',
  'potentiometer',
  'distance',
  'microbit',
  'motor-driver'
];

/** Rows below the first leg for each leg, in pin order. */
const SPAN: Partial<Record<PartKind, readonly number[]>> = {
  resistor: [0, 3],
  led: [0, 1],
  switch: [0, 2],
  button: [0, 2],
  buzzer: [0, 1],
  motor: [0, 2],
  ldr: [0, 1],
  potentiometer: [0, 1, 2],
  distance: [0, 1, 2],
  // A micro:bit on an edge-connector breakout (3V, GND, P0, P1, P2) and the driver's six pins,
  // one pin per row.
  microbit: [0, 1, 2, 3, 4],
  'motor-driver': [0, 1, 2, 3, 4, 5]
};

/** A new part's starting settings. */
export const DEFAULT_PROPS: Partial<Record<PartKind, PartProps>> = {
  battery: { volts: 3 },
  resistor: { ohms: 220 },
  led: { colour: 'red' },
  switch: { on: false },
  button: { on: false },
  ldr: { level: 0.5 },
  potentiometer: { ohms: 10_000, level: 0.5 },
  distance: { level: 0 }
};

const PREFIX: Record<PartKind, string> = {
  battery: 'bat',
  resistor: 'r',
  led: 'led',
  switch: 'sw',
  button: 'btn',
  buzzer: 'bz',
  motor: 'm',
  ldr: 'ldr',
  potentiometer: 'pot',
  distance: 'ds',
  microbit: 'mb',
  'motor-driver': 'drv'
};

/** The next free id for a part of this kind, like "led2", or a wire ("w3"). */
export function nextId(kind: PartKind | 'wire', circuit: Circuit): string {
  const used = new Set([...circuit.parts.map((p) => p.id), ...circuit.wires.map((w) => w.id)]);
  const prefix = kind === 'wire' ? 'w' : PREFIX[kind];
  for (let n = 1; ; n += 1) {
    const id = `${prefix}${String(n)}`;
    if (!used.has(id)) return id;
  }
}

/**
 * A part placed with its first leg in the tapped hole. A battery pack's leads go into the + and −
 * rails on the side tapped, in the tapped row. Null when the part can't go there (a part's legs
 * go in holes a–j, and every leg must fit on the board).
 */
export function placePart(kind: PartKind, hole: string, circuit: Circuit): Part | null {
  const m = HOLE.exec(hole);
  if (!m) return null;
  const [, letter = '', rowText = ''] = m;
  const row = Number(rowText);
  const id = nextId(kind, circuit);
  const props = DEFAULT_PROPS[kind];
  if (kind === 'battery') {
    const side = letter.length === 2 ? (letter[1] ?? 't') : 'abcde'.includes(letter) ? 't' : 'b';
    return {
      id,
      kind,
      at: { '+': `+${side}${String(row)}`, '-': `-${side}${String(row)}` },
      ...(props ? { props: { ...props } } : {})
    };
  }
  const span = SPAN[kind];
  if (!span || letter.length !== 1) return null;
  const last = span[span.length - 1] ?? 0;
  if (row + last > COLUMNS) return null;
  const pins = PARTS[kind].pins;
  const at: Record<string, string> = {};
  pins.forEach((pin, k) => {
    at[pin] = `${letter}${String(row + (span[k] ?? 0))}`;
  });
  return { id, kind, at, ...(props ? { props: { ...props } } : {}) };
}

/** Turns a part round: its legs swap ends (an LED or buzzer the other way, a motor reversed). */
export function turnPart(part: Part): Part {
  const pins = Object.keys(part.at);
  const points = pins.map((p) => part.at[p] ?? '');
  points.reverse();
  return { ...part, at: Object.fromEntries(pins.map((p, k) => [p, points[k] ?? ''])) };
}

/** Holes taken by a part's legs or a wire's ends (one thing per hole, like a real board). */
export function usedHoles(circuit: Circuit): Map<string, string> {
  const used = new Map<string, string>();
  for (const p of circuit.parts) for (const point of Object.values(p.at)) used.set(point, p.id);
  for (const w of circuit.wires) {
    used.set(w.from, w.id);
    used.set(w.to, w.id);
  }
  return used;
}

/** True when every leg of the part goes into a free hole. */
export function fits(part: Part, circuit: Circuit): boolean {
  const used = usedHoles(circuit);
  return Object.values(part.at).every((point) => !used.has(point));
}

/**
 * A part placed for the diagram view (EL-c4): the first spot, top to bottom, where every leg
 * goes into a strip with nothing else in it, so the new part joins nothing until the learner
 * joins it. A battery pack goes on the top rails, or the bottom ones if the top are in use.
 * Null when there's no room.
 */
export function autoPlace(kind: PartKind, circuit: Circuit): Part | null {
  const used = usedHoles(circuit);
  const busy = new Set([...used.keys()].map((h) => netOf(h)));
  if (kind === 'battery') {
    for (const side of ['t', 'b'] as const) {
      if (busy.has(`plus-${side}`) || busy.has(`minus-${side}`)) continue;
      return placePart(kind, side === 't' ? 'a1' : 'f1', circuit);
    }
    return null;
  }
  for (let row = 1; row <= COLUMNS; row += 1)
    for (const letter of ['a', 'f']) {
      const part = placePart(kind, `${letter}${String(row)}`, circuit);
      if (part && Object.values(part.at).every((point) => !busy.has(netOf(point)))) return part;
    }
  return null;
}

/**
 * A free hole on a node (EL-c4): a hole not yet used, in a strip or rail that already belongs
 * to the node. `nodeOf` gives the node of any point (from the solver's connections). Null when
 * all of the node's strips are full.
 */
export function freeHoleOn(
  node: number,
  circuit: Circuit,
  nodeOf: (point: string) => number
): string | null {
  const used = usedHoles(circuit);
  const nets = new Set(
    [...used.keys()].filter((point) => nodeOf(point) === node).map((point) => netOf(point))
  );
  return boardHoles().find((h) => !used.has(h.hole) && nets.has(netOf(h.hole)))?.hole ?? null;
}
