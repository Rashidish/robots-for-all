// The breakout view (electronics lab EL-13): the controller drawn as a large board with its pins
// labelled down one edge, and each other part beside it with a wire from every leg to the pin it
// is joined to, coloured by job (red 3 V or battery +, black GND or battery −, one colour per
// signal pin) and tagged with the pin's name. Worked out from the same circuit as the breadboard
// and the diagram (EL-15): which points share a node, never where the parts sit.
import type { Circuit, Part } from '../../../../packages/circuit/src/model';
import { PARTS } from '../../../../packages/circuit/src/parts';
import { connections } from '../../../../packages/circuit/src/solve';

/** The pins the lab can wire (micro:bit). */
export const MAIN_PINS = ['P0', 'P1', 'P2', '3V', 'GND'] as const;
/** Show all pins adds these, drawn but not used by the lab yet (EL-13). */
export const MORE_PINS = [
  'P3',
  'P4',
  'P5',
  'P6',
  'P7',
  'P8',
  'P9',
  'P10',
  'P11',
  'P12',
  'P13',
  'P14',
  'P15',
  'P16',
  'P19',
  'P20'
] as const;

export type Job = 'power' | 'ground' | 'p0' | 'p1' | 'p2' | 'other';

export const BREAKOUT = {
  width: 340,
  top: 24,
  pinGap: 34,
  boardX: 12,
  boardW: 100,
  partX: 196,
  partW: 132,
  legGap: 28,
  partGap: 16
} as const;

export interface BreakoutPin {
  name: string;
  y: number;
  /** A pin the lab wires (P0–P2, 3V, GND); the others are drawn only. */
  usable: boolean;
  job: Job;
}

export interface BreakoutLeg {
  pin: string;
  y: number;
  /** The board pin this leg is joined to, if any. */
  to: string | null;
  job: Job;
  /** What it is joined to when not a board pin: another part's leg, or nothing. */
  tag:
    { kind: 'pin'; name: string } | { kind: 'part'; part: string; pin: string } | { kind: 'none' };
}

export interface BreakoutPart {
  id: string;
  kind: Part['kind'];
  y: number;
  height: number;
  legs: BreakoutLeg[];
}

export interface Breakout {
  /** The controller (a micro:bit) or a battery pack standing in for it; null when neither. */
  hub: { id: string; kind: 'microbit' | 'battery' } | null;
  pins: BreakoutPin[];
  parts: BreakoutPart[];
  height: number;
}

export function jobOf(pin: string): Job {
  if (pin === '3V' || pin === '+') return 'power';
  if (pin === 'GND' || pin === '-') return 'ground';
  if (pin === 'P0') return 'p0';
  if (pin === 'P1') return 'p1';
  if (pin === 'P2') return 'p2';
  return 'other';
}

/** The breakout view of a circuit; `allPins` draws every micro:bit pin. */
export function layoutBreakout(circuit: Circuit, allPins = false): Breakout {
  const B = BREAKOUT;
  const node = connections(circuit);
  const hubPart =
    circuit.parts.find((p) => p.kind === 'microbit') ??
    circuit.parts.find((p) => p.kind === 'battery') ??
    null;
  const hub = hubPart ? { id: hubPart.id, kind: hubPart.kind as 'microbit' | 'battery' } : null;
  const point = (p: Part, pin: string) => p.at[pin] ?? `${p.id}.${pin}`;

  const pinNames: string[] = !hubPart
    ? []
    : hubPart.kind === 'microbit'
      ? [...MAIN_PINS, ...(allPins ? MORE_PINS : [])]
      : ['+', '-'];
  const pins: BreakoutPin[] = pinNames.map((name, i) => ({
    name,
    y: B.top + 20 + i * B.pinGap,
    usable: hubPart?.kind !== 'microbit' || (MAIN_PINS as readonly string[]).includes(name),
    job: jobOf(name)
  }));
  // Each node the hub's usable pins sit on, to the pin's name (the first name wins).
  const hubNode = new Map<number, string>();
  if (hubPart)
    for (const pin of PARTS[hubPart.kind].pins) {
      const n = node(point(hubPart, pin));
      if (!hubNode.has(n)) hubNode.set(n, pin);
    }

  const others = circuit.parts.filter((p) => p !== hubPart);
  const parts: BreakoutPart[] = [];
  let y = B.top;
  for (const p of others) {
    const names = PARTS[p.kind].pins;
    const legs: BreakoutLeg[] = names.map((pin, i) => {
      const n = node(point(p, pin));
      const to = hubNode.get(n) ?? null;
      let tag: BreakoutLeg['tag'] = { kind: 'none' };
      if (to) tag = { kind: 'pin', name: to };
      else {
        const mate = others.find(
          (q) => q !== p && PARTS[q.kind].pins.some((qp) => node(point(q, qp)) === n)
        );
        const matePin = mate && PARTS[mate.kind].pins.find((qp) => node(point(mate, qp)) === n);
        if (mate && matePin) tag = { kind: 'part', part: mate.id, pin: matePin };
      }
      return { pin, y: y + 24 + i * B.legGap, to, job: to ? jobOf(to) : 'other', tag };
    });
    const height = 24 + names.length * B.legGap;
    parts.push({ id: p.id, kind: p.kind, y, height, legs });
    y += height + B.partGap;
  }
  const pinsBottom = pins.length ? (pins.at(-1)?.y ?? 0) + B.pinGap : B.top;
  return { hub, pins, parts, height: Math.max(pinsBottom, y) + B.top };
}

/** The y of a board pin, for drawing a wire to it. */
export const pinY = (b: Breakout, name: string): number | null =>
  b.pins.find((p) => p.name === name)?.y ?? null;
