// The circuit diagram view (electronics lab EL-3): the same circuit drawn with CAPS symbols,
// worked out from the breadboard. Every node (points joined by wires and the board's strips)
// becomes one upright line, ordered from the highest voltage on the left to the lowest on the
// right, so current flows left to right. Each part sits on its own row between the lines of its
// legs, drawn from its first leg to its second. Wires disappear into the lines, as in a real
// circuit diagram. The micro:bit and the motor driver are blocks (EL-c3): a labelled box joined
// to the line of each pin that is connected to something.
import type { Circuit, Part } from '../../../../packages/circuit/src/model';
import { connections, type Solution } from '../../../../packages/circuit/src/solve';

export const DIAGRAM = { column: 84, row: 56, margin: 28 } as const;

export interface DiagramRow {
  part: Part;
  /** Where the part's first and second legs meet their node lines. */
  x1: number;
  x2: number;
  y: number;
  /** For a potentiometer: the wiper's node line. */
  wiperX?: number;
  /** For a block (micro:bit, motor driver): its connected pins and their node lines. */
  pins?: Array<{ name: string; x: number }>;
}

export interface DiagramLine {
  /** The node it stands for (from the solver's connections), for joining lines (EL-c4). */
  node: number;
  x: number;
  top: number;
  bottom: number;
  /** Rows where a part joins this line, for the junction dots. */
  joins: number[];
}

export interface Diagram {
  width: number;
  height: number;
  lines: DiagramLine[];
  rows: DiagramRow[];
}

const TWO_LEG: ReadonlySet<string> = new Set([
  'battery',
  'resistor',
  'led',
  'switch',
  'button',
  'buzzer',
  'motor',
  'ldr',
  'potentiometer'
]);

const BLOCK: ReadonlySet<string> = new Set(['microbit', 'motor-driver', 'distance']);

/** Lays the circuit out as a diagram, using the solver's voltages to order the node lines. */
export function layoutDiagram(circuit: Circuit, solution: Solution): Diagram {
  const node = connections(circuit);
  const parts = circuit.parts.filter((p) => TWO_LEG.has(p.kind));
  const blocks = circuit.parts.filter((p) => BLOCK.has(p.kind));
  // A block's pin is drawn only when it joins something else: an unused pin has no line.
  const count = new Map<number, number>();
  for (const p of circuit.parts)
    for (const point of Object.values(p.at))
      count.set(node(point), (count.get(node(point)) ?? 0) + 1);
  const joined = (p: Part) =>
    Object.entries(p.at).filter(([, point]) => (count.get(node(point)) ?? 0) > 1);
  const legs = (p: Part) => {
    const pins = Object.keys(p.at);
    const first = p.at[pins[0] ?? ''] ?? '';
    const last = p.kind === 'potentiometer' ? (p.at['b'] ?? '') : (p.at[pins[1] ?? ''] ?? '');
    return { first, last, wiper: p.kind === 'potentiometer' ? (p.at['w'] ?? '') : null };
  };

  // Nodes in the order they first appear, each with its voltage.
  const volts = new Map<number, number>();
  const seen: number[] = [];
  const see = (point: string) => {
    const n = node(point);
    if (!volts.has(n)) {
      volts.set(n, solution.volts[point] ?? 0);
      seen.push(n);
    }
  };
  for (const p of parts) {
    const { first, last, wiper } = legs(p);
    see(first);
    see(last);
    if (wiper) see(wiper);
  }
  for (const b of blocks) for (const [, point] of joined(b)) see(point);
  // Highest voltage on the left; nearly equal voltages keep their order.
  const order = [...seen].sort((a, b) => {
    const d = (volts.get(b) ?? 0) - (volts.get(a) ?? 0);
    return Math.abs(d) > 1e-6 ? d : seen.indexOf(a) - seen.indexOf(b);
  });
  const xOf = new Map(order.map((n, k) => [n, DIAGRAM.margin + k * DIAGRAM.column]));
  const x = (point: string) => xOf.get(node(point)) ?? DIAGRAM.margin;

  // Batteries first, then the rest in the order they were placed.
  const sorted = [
    ...parts.filter((p) => p.kind === 'battery'),
    ...parts.filter((p) => p.kind !== 'battery')
  ];
  const rows: DiagramRow[] = [];
  let y = DIAGRAM.margin;
  for (const p of sorted) {
    const { first, last, wiper } = legs(p);
    rows.push({ part: p, x1: x(first), x2: x(last), y, ...(wiper ? { wiperX: x(wiper) } : {}) });
    y += p.kind === 'potentiometer' ? DIAGRAM.row * 1.5 : DIAGRAM.row;
  }
  for (const b of blocks) {
    const pins = joined(b).map(([name, point]) => ({ name, x: x(point) }));
    const xs = pins.map((q) => q.x);
    const x1 = xs.length ? Math.min(...xs) : DIAGRAM.margin;
    const x2 = xs.length ? Math.max(...xs) : DIAGRAM.margin;
    rows.push({ part: b, x1, x2, y, pins });
    y += DIAGRAM.row;
  }

  const lines: DiagramLine[] = order.map((n) => {
    const lx = xOf.get(n) ?? 0;
    const joins = rows.flatMap((r) => {
      const ys: number[] = [];
      if (r.pins ? r.pins.some((q) => q.x === lx) : r.x1 === lx || r.x2 === lx) ys.push(r.y);
      if (r.wiperX === lx) ys.push(r.y + DIAGRAM.row * 0.75);
      return ys;
    });
    // A line with one part on it still gets some length, so it can be tapped to join it.
    const top = Math.min(...joins);
    const bottom = Math.max(...joins);
    return {
      node: n,
      x: lx,
      top: bottom - top < 1 ? top - 14 : top,
      bottom: bottom - top < 1 ? bottom + 14 : bottom,
      joins
    };
  });

  return {
    width: Math.max(DIAGRAM.margin * 2 + Math.max(order.length - 1, 1) * DIAGRAM.column, 200),
    height: Math.max(y - DIAGRAM.row + DIAGRAM.margin * 2, 120),
    lines,
    rows
  };
}

/** A block's pin names at each line it joins (two pins on one line share it, as "3V/P0"). */
export function pinLabels(r: DiagramRow): Array<{ x: number; names: string }> {
  const at = new Map<number, string[]>();
  for (const q of r.pins ?? []) at.set(q.x, [...(at.get(q.x) ?? []), q.name]);
  return [...at].map(([x, names]) => ({ x, names: names.join('/') }));
}
