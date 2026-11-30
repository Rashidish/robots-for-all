// Class kit (robot-parts-next spec §2.3): one shopping list for a class doing one lesson or a set
// of lessons. Each part is counted by how it's shared: one each (× learners), one per group
// (× groups) or one for the class. Across several lessons, materials and small parts are used up
// and add together; consumables, tools and electronics last the term, so the kit needs the most
// any one lesson uses. Kept free of zod so it can run in the browser.

/** The catalogue facts the kit needs about a part. */
export interface KitPart {
  id: string;
  zar: [number, number];
  per: 'learner' | 'group' | 'class';
  kind: 'material' | 'consumable' | 'tool' | 'part' | 'electronics';
  adult_help?: boolean | undefined;
}

/** One line of a lesson's "What you need": a catalogue part, or free text with no price. */
export interface KitNeed {
  part?: string | undefined;
  item: string;
  qty: number;
  substitute?: string | undefined;
}

export interface KitLine {
  part: KitPart;
  /** How many to have for the class. */
  count: number;
  /** How many are still needed when every stand-in is used. */
  standInCount: number;
  /** A stand-in one of the lessons suggests, if any. */
  substitute?: string | undefined;
  cost: [number, number];
}

export interface Kit {
  groups: number;
  lines: KitLine[];
  /** Free-text things with no catalogue part (phones, printed cards…), once each. */
  also: { item: string; qty: number; lesson: string }[];
  standIns: [number, number];
  real: [number, number];
  /** Parts that need an adult, for the safety note. */
  adultHelp: KitPart[];
}

const USED_UP = new Set<KitPart['kind']>(['material', 'part']);
const KIND_ORDER: KitPart['kind'][] = ['material', 'part', 'consumable', 'tool', 'electronics'];

export const groupsFor = (learners: number, groupSize: number): number =>
  learners <= 0 ? 0 : Math.ceil(learners / Math.max(1, groupSize));

export function classKit(
  lessons: readonly { id: string; needs: readonly KitNeed[] }[],
  catalogue: ReadonlyMap<string, KitPart>,
  learners: number,
  groupSize: number
): Kit {
  const n = Math.max(0, Math.floor(learners));
  const groups = groupsFor(n, Math.floor(groupSize));
  const times = { learner: n, group: groups, class: n > 0 ? 1 : 0 };
  const lines = new Map<string, KitLine & { order: number }>();
  const also = new Map<string, { item: string; qty: number; lesson: string }>();

  for (const lesson of lessons) {
    // One lesson's count per part first: a part may be listed twice in one lesson.
    const here = new Map<string, { count: number; standIn: number; substitute?: string }>();
    for (const need of lesson.needs) {
      const part = need.part ? catalogue.get(need.part) : undefined;
      if (!part) {
        const key = need.item.trim().toLowerCase();
        if (!also.has(key)) also.set(key, { item: need.item, qty: need.qty, lesson: lesson.id });
        continue;
      }
      const count = need.qty * times[part.per];
      const h = here.get(part.id) ?? { count: 0, standIn: 0 };
      h.count += count;
      if (!need.substitute) h.standIn += count;
      else h.substitute ??= need.substitute;
      here.set(part.id, h);
    }
    for (const [id, h] of here) {
      const part = catalogue.get(id) as KitPart;
      const line = lines.get(id) ?? {
        part,
        count: 0,
        standInCount: 0,
        cost: [0, 0] as [number, number],
        order: lines.size
      };
      if (USED_UP.has(part.kind)) {
        line.count += h.count;
        line.standInCount += h.standIn;
      } else {
        line.count = Math.max(line.count, h.count);
        line.standInCount = Math.max(line.standInCount, h.standIn);
      }
      line.substitute ??= h.substitute;
      lines.set(id, line);
    }
  }

  const standIns: [number, number] = [0, 0];
  const real: [number, number] = [0, 0];
  const out: KitLine[] = [...lines.values()]
    .filter((l) => l.count > 0)
    .sort(
      (a, b) =>
        KIND_ORDER.indexOf(a.part.kind) - KIND_ORDER.indexOf(b.part.kind) || a.order - b.order
    )
    .map((full) => {
      const l: KitLine = {
        part: full.part,
        count: full.count,
        standInCount: full.standInCount,
        substitute: full.substitute,
        cost: full.cost
      };
      const [lo, hi] = l.part.zar;
      l.cost = [Math.round(lo * l.count), Math.round(hi * l.count)];
      real[0] += lo * l.count;
      real[1] += hi * l.count;
      standIns[0] += lo * l.standInCount;
      standIns[1] += hi * l.standInCount;
      return l;
    });
  return {
    groups,
    lines: out,
    also: [...also.values()],
    standIns: [Math.round(standIns[0]), Math.round(standIns[1])],
    real: [Math.round(real[0]), Math.round(real[1])],
    adultHelp: out.filter((l) => l.part.adult_help).map((l) => l.part)
  };
}

/** Lesson ids from `?lessons=a,b`, keeping only known ones, in the order given, once each. */
export function lessonsFromQuery(search: string, known: ReadonlySet<string>): string[] {
  const raw = new URLSearchParams(search).get('lessons') ?? '';
  return [...new Set(raw.split(',').map((s) => s.trim()))].filter((id) => known.has(id));
}
