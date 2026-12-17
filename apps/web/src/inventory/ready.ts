// Lesson readiness (docs/specs/inventory.md IN-9; IN-c3): on a lesson page, how many learners the
// teacher's or parent's inventory is enough for, and what is short for a class of a given size.
// Worked out on the phone from what is already kept there: My inventory (IndexedDB) or an
// organisation's inventory as last seen on this phone. No request is made.
import type { Item } from './inventory';
import type { MyItem } from './mine';

/** One line of the lesson's "What you need", as the page hands it over. */
export interface ReadyNeed {
  item: string;
  qty: number;
  substitute?: string | undefined;
  /** The catalogue part, if the line names one, and how a class shares it. */
  part?: { id: string; per: 'learner' | 'group' | 'class' } | undefined;
}

/** How many of each catalogue part there are. */
export type Stock = Map<string, number>;

function add(stock: Stock, part: string | null, n: number): void {
  if (!part || !(n > 0)) return;
  stock.set(part, (stock.get(part) ?? 0) + n);
}

/**
 * An organisation's stock: loose parts and consumables by quantity, and each kit's parts
 * (a full kit's parts times the number of kits, less the parts marked missing). Broken
 * things don't count.
 */
export function orgStock(items: readonly Item[]): Stock {
  const stock: Stock = new Map();
  for (const i of items) {
    if (i.condition === 'broken') continue;
    if (i.kind === 'kit')
      for (const k of i.kit_parts)
        add(stock, k.part, Math.max(0, k.expected * i.quantity - k.missing));
    else add(stock, i.part, i.quantity);
  }
  return stock;
}

/** My inventory's stock: everything that names a catalogue part. */
export function myStock(items: readonly MyItem[]): Stock {
  const stock: Stock = new Map();
  for (const i of items) add(stock, i.part, i.quantity);
  return stock;
}

export interface Short {
  part: string;
  item: string;
  /** How many the class needs, how many there are, and how many more to find. */
  need: number;
  have: number;
  more: number;
  substitute?: string | undefined;
}

export interface Readiness {
  /** The most learners the stock is enough for; null when no counted part limits it. */
  enough: number | null;
  /** What is short for `learners` (stand-in lines too, with their stand-in). */
  short: Short[];
  /** Lines with no catalogue part, which an inventory can't count. */
  notCounted: string[];
}

const groupsFor = (learners: number, groupSize: number): number =>
  learners <= 0 ? 0 : Math.ceil(learners / Math.max(1, groupSize));

/**
 * Readiness for one lesson. A line with a stand-in never limits the number of learners (the
 * stand-in is free or cheap), but is listed as short with its stand-in when there aren't enough.
 */
export function readiness(
  needs: readonly ReadyNeed[],
  stock: Stock,
  learners: number,
  groupSize: number
): Readiness {
  const size = Math.max(1, Math.floor(groupSize) || 1);
  const n = Math.max(0, Math.floor(learners) || 0);
  // One line per part: a part may be listed twice.
  const lines = new Map<
    string,
    { item: string; per: 'learner' | 'group' | 'class'; qty: number; substitute?: string }
  >();
  const notCounted: string[] = [];
  for (const need of needs) {
    if (!need.part) {
      if (!notCounted.includes(need.item)) notCounted.push(need.item);
      continue;
    }
    const line = lines.get(need.part.id) ?? { item: need.item, per: need.part.per, qty: 0 };
    line.qty += need.qty;
    if (need.substitute) line.substitute ??= need.substitute;
    lines.set(need.part.id, line);
  }

  let enough: number | null = null;
  const short: Short[] = [];
  const times = { learner: n, group: groupsFor(n, size), class: n > 0 ? 1 : 0 };
  for (const [part, line] of lines) {
    if (line.qty <= 0) continue;
    const have = stock.get(part) ?? 0;
    if (!line.substitute) {
      const sets = Math.floor(have / line.qty);
      const most =
        line.per === 'learner' ? sets : line.per === 'group' ? sets * size : sets >= 1 ? null : 0;
      if (most !== null) enough = enough === null ? most : Math.min(enough, most);
    }
    const need = line.qty * times[line.per];
    if (need > have)
      short.push({
        part,
        item: line.item,
        need,
        have,
        more: need - have,
        substitute: line.substitute
      });
  }
  return { enough, short, notCounted };
}
