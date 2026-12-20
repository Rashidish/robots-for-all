// The breakout view (electronics lab EL-13): the controller drawn as a large board with its pins
// labelled down one edge, and each other part beside it with a wire from every leg to the pin it
// is joined to, coloured by job (red 3 V or battery +, black GND or battery −, one colour per
// signal pin) and tagged with the pin's name. Worked out from the same circuit as the breadboard
// and the diagram (EL-15): which points share a node, never where the parts sit.
import type { Circuit, Part } from '../../../../packages/circuit/src/model';
import { PARTS } from '../../../../packages/circuit/src/parts';
import { isHole } from '../../../../packages/circuit/src/breadboard';
import { connections, solve } from '../../../../packages/circuit/src/solve';
import { freeHoleOn, nextId } from './layout';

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

/**
 * A wire between two parts' legs that meet away from the board's pins (EL-13a): drawn out from
 * the first leg into its own lane left of the parts, down or up, and into the second, so it never
 * crosses a part. A join on a pin's net needs none: each leg already has a wire from the pin.
 */
export interface BreakoutJoin {
  from: { part: string; pin: string; y: number };
  to: { part: string; pin: string; y: number };
  /** The lane's x, between the board's wires and the parts. */
  x: number;
  job: Job;
}

export interface Breakout {
  /** The controller (a micro:bit) or a battery pack standing in for it; null when neither. */
  hub: { id: string; kind: 'microbit' | 'battery' } | null;
  pins: BreakoutPin[];
  parts: BreakoutPart[];
  joins: BreakoutJoin[];
  height: number;
}

/** How far apart the join lanes are, and how many before they start again. */
export const JOIN_LANE = { gap: 7, count: 8 } as const;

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
  const point = pointOf;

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
  // EL-13a: the legs on each net with no board pin, joined in a chain, one lane per wire.
  const nets = new Map<number, { part: string; pin: string; y: number }[]>();
  for (const bp of parts) {
    const p = others.find((q) => q.id === bp.id);
    if (!p) continue;
    for (const leg of bp.legs) {
      if (leg.to) continue;
      const n = node(point(p, leg.pin));
      nets.set(n, [...(nets.get(n) ?? []), { part: bp.id, pin: leg.pin, y: leg.y }]);
    }
  }
  const joins: BreakoutJoin[] = [];
  for (const legs of nets.values())
    for (let i = 1; i < legs.length; i++) {
      const from = legs[i - 1];
      const to = legs[i];
      if (!from || !to) continue;
      const lane = joins.length % JOIN_LANE.count;
      joins.push({ from, to, x: B.partX - 10 - lane * JOIN_LANE.gap, job: 'other' });
    }
  const pinsBottom = pins.length ? (pins.at(-1)?.y ?? 0) + B.pinGap : B.top;
  return { hub, pins, parts, joins, height: Math.max(pinsBottom, y) + B.top };
}

/** The y of a board pin, for drawing a wire to it. */
export const pinY = (b: Breakout, name: string): number | null =>
  b.pins.find((p) => p.name === name)?.y ?? null;

/** A point where a part's pin sits: its breadboard hole, or a point off the board. */
export const pointOf = (part: Part, pin: string): string => part.at[pin] ?? `${part.id}.${pin}`;

/**
 * Where a new wire can end on the node of `point` (EL-21): the point itself when it is off the
 * board (a clip on a pin can take more than one wire), else a free hole in a strip on its node.
 * Null when every strip on the node is full.
 */
function wireEnd(point: string, circuit: Circuit, nodeOf: (p: string) => number): string | null {
  if (!isHole(point)) return point;
  return freeHoleOn(nodeOf(point), circuit, nodeOf);
}

/**
 * Joins a part's leg to a point with a new wire (EL-21), or null when there is no free hole on
 * one side. The wire goes between free holes, so nothing already in place moves.
 */
export function joinLeg(circuit: Circuit, partId: string, pin: string, to: string): Circuit | null {
  const part = circuit.parts.find((p) => p.id === partId);
  if (!part) return null;
  const nodeOf = connections(circuit);
  const from = wireEnd(pointOf(part, pin), circuit, nodeOf);
  const end = wireEnd(to, circuit, nodeOf);
  if (!from || !end || from === end) return null;
  const id = nextId('wire', circuit);
  return {
    parts: circuit.parts.map((p) => ({ ...p, at: { ...p.at } })),
    wires: [...circuit.wires.map((w) => ({ ...w })), { id, from, to: end }]
  };
}

export interface LegChoice {
  /** A board pin of the hub, or another part's leg. */
  kind: 'pin' | 'part';
  /** The pin's name, or the other part's id. */
  name: string;
  /** The other part's leg (kind 'part'). */
  pin: string | null;
  /** The point the wire goes to. */
  point: string;
  /** Joined already; greyed with why (a translation key) when it can't or shouldn't be chosen. */
  joined: boolean;
  reason: string | null;
}

/**
 * Where a leg can go (EL-21): the hub's usable pins, then every other part's legs. A choice is
 * greyed with a reason when it joins the part to itself, when there is no free hole for the wire,
 * or when the new wire would make a problem the circuit didn't have (an LED straight to 3V would
 * burn out; a short circuit), shown as `lab_unsafe_<problem>`.
 */
export function legChoices(circuit: Circuit, partId: string, pin: string): LegChoice[] {
  const part = circuit.parts.find((p) => p.id === partId);
  if (!part) return [];
  const nodeOf = connections(circuit);
  const here = nodeOf(pointOf(part, pin));
  const before = new Set(issues(circuit).map((q) => `${q.key}:${q.part}`));
  const hub =
    circuit.parts.find((p) => p.kind === 'microbit') ??
    circuit.parts.find((p) => p.kind === 'battery') ??
    null;
  const targets: Array<Omit<LegChoice, 'joined' | 'reason'>> = [];
  if (hub && hub !== part)
    for (const name of hub.kind === 'microbit' ? MAIN_PINS : (['+', '-'] as const))
      targets.push({ kind: 'pin', name, pin: null, point: pointOf(hub, name) });
  for (const other of circuit.parts)
    if (other !== hub && !(other === part && PARTS[other.kind].pins.length < 2))
      for (const otherPin of PARTS[other.kind].pins)
        if (!(other === part && otherPin === pin))
          targets.push({
            kind: 'part',
            name: other.id,
            pin: otherPin,
            point: pointOf(other, otherPin)
          });

  return targets.map((target) => {
    const joined = nodeOf(target.point) === here;
    if (joined) return { ...target, joined, reason: null };
    if (target.kind === 'part' && target.name === partId)
      return { ...target, joined, reason: 'lab_unsafe_same_part' };
    const next = joinLeg(circuit, partId, pin, target.point);
    if (!next) return { ...target, joined, reason: 'lab_no_room' };
    return { ...target, joined, reason: unsafe(next, before) };
  });
}

/** The ground of each part that has one: the micro:bit's GND, a battery's −, a driver's GND. */
const GROUND_PINS: Partial<Record<Part['kind'], string>> = {
  microbit: 'GND',
  battery: '-',
  'motor-driver': 'GND',
  distance: 'GND'
};

/** Parts whose two legs must never meet: no current would go through them. */
const TWO_LEGS: Partial<Record<Part['kind'], readonly [string, string]>> = {
  led: ['anode', 'cathode'],
  buzzer: ['+', '-'],
  motor: ['a', 'b']
};

/** Parts with a + and a − leg, which work only one way round. */
const POLES: Partial<Record<Part['kind'], readonly [string, string]>> = {
  led: ['anode', 'cathode'],
  buzzer: ['+', '-'],
  distance: ['VCC', 'GND']
};

/** The supply of each part that has one: the micro:bit's 3V, a battery's +. */
const SUPPLY_PINS: Partial<Record<Part['kind'], string>> = { microbit: '3V', battery: '+' };

export type Mistake = 'lab_warn_bypassed' | 'lab_warn_plus_ground' | 'lab_warn_reversed';

/**
 * Two wiring mistakes the engine can't see, as they make nothing hot (EL-23): a part with both
 * legs on one point, so it is left out of the circuit, and a battery's + joined to a ground, so
 * the battery pushes backwards into the micro:bit. A battery with + and − both on a ground is
 * the engine's short circuit instead. A third the engine sees only while current flows: an LED or
 * buzzer the wrong way round, its + leg on a ground or its − leg on a supply (3V, a battery's +).
 */
export function mistakes(circuit: Circuit): Array<{ key: Mistake; part: string }> {
  const node = connections(circuit);
  const at = (p: Part, pin: string) => node(pointOf(p, pin));
  const grounds = new Set<number>();
  const allGrounds = new Set<number>();
  const supplies = new Set<number>();
  for (const p of circuit.parts) {
    const pin = GROUND_PINS[p.kind];
    if (pin) allGrounds.add(at(p, pin));
    if (pin && p.kind !== 'battery') grounds.add(at(p, pin));
    const supply = SUPPLY_PINS[p.kind];
    if (supply) supplies.add(at(p, supply));
  }
  const out: Array<{ key: Mistake; part: string }> = [];
  for (const p of circuit.parts) {
    const legs = TWO_LEGS[p.kind];
    if (legs && at(p, legs[0]) === at(p, legs[1]))
      out.push({ key: 'lab_warn_bypassed', part: p.id });
    if (p.kind === 'battery' && grounds.has(at(p, '+')) && at(p, '+') !== at(p, '-'))
      out.push({ key: 'lab_warn_plus_ground', part: p.id });
    const poles = POLES[p.kind];
    if (poles) {
      const plus = at(p, poles[0]);
      const minus = at(p, poles[1]);
      // A node that is both a ground and a supply is the battery's mistake, not the part's.
      const ground = (n: number) => allGrounds.has(n) && !supplies.has(n);
      const supply = (n: number) => supplies.has(n) && !allGrounds.has(n);
      if (plus !== minus && (ground(plus) || supply(minus)))
        out.push({ key: 'lab_warn_reversed', part: p.id });
    }
  }
  return out;
}

/** The engine's problems and the lab's mistakes together. */
const issues = (c: Circuit) => [...solve(c).problems, ...mistakes(c)];

/** Why a change is refused: the first problem it makes that wasn't there `before`, or null. */
function unsafe(next: Circuit, before: Set<string>): string | null {
  const fresh = issues(next).find((q) => !before.has(`${q.key}:${q.part}`));
  return fresh ? `lab_unsafe_${fresh.key.replace(/^(circuit|lab_warn)_/, '')}` : null;
}

/**
 * Connect all grounds (EL-22): every ground joined to the first one with a wire. `next` is null
 * when nothing changes, and `key` says why: joined already (or only one ground), a strip is full,
 * or joining would make a problem the circuit didn't have (`lab_unsafe_…`), which is refused.
 */
export function joinGrounds(circuit: Circuit): { next: Circuit | null; key: string } {
  const grounds = circuit.parts.flatMap((p) => {
    const pin = GROUND_PINS[p.kind];
    return pin ? [{ part: p.id, pin, point: pointOf(p, pin) }] : [];
  });
  const first = grounds[0];
  if (!first) return { next: null, key: 'lab_grounds_already' };
  let next = circuit;
  for (const g of grounds.slice(1)) {
    const nodeOf = connections(next);
    if (nodeOf(g.point) === nodeOf(first.point)) continue;
    const joined = joinLeg(next, g.part, g.pin, first.point);
    if (!joined) return { next: null, key: 'lab_no_room' };
    next = joined;
  }
  if (next === circuit) return { next: null, key: 'lab_grounds_already' };
  const why = unsafe(next, new Set(issues(circuit).map((q) => `${q.key}:${q.part}`)));
  return why ? { next: null, key: why } : { next, key: 'lab_grounds_done' };
}
