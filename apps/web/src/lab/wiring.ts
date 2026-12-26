// Print wiring (electronics lab EL-9): the circuit as a sheet to build from with real parts.
// Wires are numbered in the order they were added; parts are listed with their holes; the
// shopping list counts catalogue parts (content/parts/catalogue.json) with their price ranges.
// A battery pack is its holder plus AA cells; each wire is a jumper wire. Parts the catalogue
// doesn't list yet (resistors, LEDs, LDRs, buzzers) are listed without a price.
import type { Circuit } from '../../../../packages/circuit/src/model';
import { PARTS, type PartKind } from '../../../../packages/circuit/src/parts';

/** Catalogue parts the lab can ask for: the page passes their names and prices. */
export const LAB_SHOP_PARTS = [
  'aa-battery',
  'battery-holder-two-aa',
  'battery-holder-three-aa',
  'hobby-motor',
  'microbit',
  'motor-driver',
  'jumper-wire'
] as const;

/**
 * A catalogue part's name and price range in rand (low, high), from the page; no range while the
 * price list is off (modules MOD-g4aq).
 */
export type Shop = Record<string, { name: string; zar?: [number, number] }>;

export interface WiringSheet {
  wires: Array<{ n: number; from: string; to: string }>;
  parts: Array<{ id: string; kind: PartKind; holes: string[] }>;
  /** Catalogue parts to buy, with their count and the range for that many. */
  shopping: Array<{ part: string; name: string; qty: number; zar?: [number, number] }>;
  /** Parts not in the catalogue yet: kind and count. */
  unpriced: Array<{ kind: PartKind; qty: number }>;
  total: [number, number];
  /** Any part has a price (false while the price list is off): show prices and the total. */
  priced: boolean;
}

/** The holder for a pack of this many cells, when the catalogue has one. */
const HOLDER: Record<number, string> = {
  2: 'battery-holder-two-aa',
  3: 'battery-holder-three-aa'
};

export function wiringSheet(circuit: Circuit, shop: Shop): WiringSheet {
  const counts = new Map<string, number>();
  const unpriced = new Map<PartKind, number>();
  const add = (part: string, qty = 1) => counts.set(part, (counts.get(part) ?? 0) + qty);
  for (const p of circuit.parts) {
    if (p.kind === 'battery') {
      const cells = Math.max(1, Math.round((p.props?.volts ?? 3) / 1.5));
      add('aa-battery', cells);
      const holder = HOLDER[cells];
      if (holder) add(holder);
      else unpriced.set('battery', (unpriced.get('battery') ?? 0) + 1);
      continue;
    }
    const part = PARTS[p.kind].part;
    if (part && shop[part]) add(part);
    else unpriced.set(p.kind, (unpriced.get(p.kind) ?? 0) + 1);
  }
  if (circuit.wires.length) add('jumper-wire', circuit.wires.length);

  const shopping = [...counts]
    .filter(([part]) => shop[part])
    .map(([part, qty]) => {
      const item = shop[part] ?? { name: part };
      return {
        part,
        name: item.name,
        qty,
        ...(item.zar ? { zar: [item.zar[0] * qty, item.zar[1] * qty] as [number, number] } : {})
      };
    });
  const total = shopping.reduce<[number, number]>(
    (sum, s) => (s.zar ? [sum[0] + s.zar[0], sum[1] + s.zar[1]] : sum),
    [0, 0]
  );
  return {
    wires: circuit.wires.map((w, k) => ({ n: k + 1, from: w.from, to: w.to })),
    parts: circuit.parts.map((p) => ({ id: p.id, kind: p.kind, holes: Object.values(p.at) })),
    shopping,
    unpriced: [...unpriced].map(([kind, qty]) => ({ kind, qty })),
    total,
    priced: shopping.some((s) => s.zar)
  };
}

/** "R0–R10", or "R15" when low and high are the same (as the lessons' "You will need"). */
export const rand = ([lo, hi]: [number, number]): string =>
  lo === hi ? `R${String(lo)}` : `R${String(lo)}–R${String(hi)}`;
