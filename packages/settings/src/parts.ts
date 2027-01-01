// The parts catalogue (robot-parts-next spec §2.1, §2.4): every buyable part once, with a price
// range in rand, the date it was checked, how it is shared and, for electrical parts, its voltage
// and battery. Lessons name parts by id ("What you need", §2.2). Pure checks: the public build and
// (later) the back office's Shop → Price list use the same ones.
import { z } from 'astro/zod';
import { buyLinkProblem, buyLinkSchema, type Store } from './stores';

/** Lower-case words joined by "-"; words after the first may hold digits (ultrasonic-3v). */
export const PART_ID = /^[a-z]+(-[a-z0-9]+)*$/;
/** How a part fits a kit (docs/parts-servos-sensors.md §8): class kits stay cheap. */
export const PART_TIERS = ['class', 'optional', 'advanced', 'avoid'] as const;
/** Whether it works with the micro:bit's 3 V (yes, over I2C, or not at all). */
export const MICROBIT_FIT = ['yes', 'i2c', 'no'] as const;
/** Prices older than this are flagged "due for a price check" (§2.1). */
export const PRICE_MAX_AGE_DAYS = 365;
/** Battery-only, low voltage (CLAUDE.md §8). */
export const MAX_VOLTS = 6;

export const partSchema = z
  .object({
    id: z.string().regex(PART_ID, 'part ids are lower-case words joined by "-", like hobby-motor'),
    /** Price range in rand for one part, as a lesson counts it. */
    zar: z.tuple([z.number().min(0), z.number().min(0)]),
    /** YYYY-MM-DD the price was checked. */
    checked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    /** How a class shares it: one each, one per group, or one for the class (§2.3). */
    per: z.enum(['learner', 'group', 'class']),
    kind: z.enum(['material', 'consumable', 'tool', 'part', 'electronics']),
    /** Where the price came from: a shop or supplier name (no prices copied wholesale). */
    source: z.string().min(3),
    voltage: z.string().min(2).optional(),
    battery: z.enum(['aa', 'aaa', 'coin', 'button', 'lipo']).optional(),
    /** LiPo only: the lowest grade it may appear in (Senior Phase, spec §2.4). */
    min_grade: z.number().int().min(0).max(12).optional(),
    adult_help: z.boolean().default(false),
    machine: z.string().regex(PART_ID).optional(),
    electronic: z.string().regex(PART_ID).optional(),
    /** Where to buy (§2.6): the same part at one or more shops in content/parts/stores.json. */
    buy: z.array(buyLinkSchema).optional(),
    /** Class kit, optional, advanced, or avoid (CAT-a; docs/parts-servos-sensors.md §8). */
    tier: z.enum(PART_TIERS).optional(),
    /** Works with the micro:bit: yes, over I2C, or no (a 5 V signal back can damage it). */
    microbit: z.enum(MICROBIT_FIT).optional(),
    /** AI-sourced entries (CAT-a) say so, and show on the live site only once a person checks them. */
    ai_generated: z.boolean().optional(),
    /** Who checked an AI-sourced entry; null until then (drafts preview only). */
    reviewed_by: z.string().min(2).nullable().optional()
  })
  .strict();

export type Part = z.infer<typeof partSchema>;

/** The volts named in a voltage like "3 V (2 × AA)" or "3–6 V". */
export function volts(voltage: string): number[] {
  return [...voltage.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:[–-]\s*(\d+(?:[.,]\d+)?)\s*)?V\b/g)].flatMap(
    (m) => [m[1], m[2]].flatMap((n) => (n ? [Number(n.replace(',', '.'))] : []))
  );
}

/** Problems that fail the build (§2.4), and warnings (old prices). */
export function catalogueProblems(
  raw: unknown,
  today: string,
  known: {
    machines: ReadonlySet<string>;
    electronics: ReadonlySet<string>;
    /** The shops list, for buy links (§2.6). */
    stores?: ReadonlyMap<string, Store>;
  }
): { problems: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  const parsed = z
    .object({ parts: z.array(z.unknown()) })
    .strict()
    .safeParse(raw);
  if (!parsed.success) return { problems: ['catalogue.json must be { "parts": [...] }'], warnings };
  const seen = new Set<string>();
  parsed.data.parts.forEach((item, i) => {
    const r = partSchema.safeParse(item);
    if (!r.success) {
      for (const issue of r.error.issues)
        problems.push(`parts[${i}].${issue.path.join('.')}: ${issue.message}`);
      return;
    }
    const p = r.data;
    const at = `part "${p.id}"`;
    if (seen.has(p.id)) problems.push(`${at}: listed twice`);
    seen.add(p.id);
    if (p.zar[0] > p.zar[1]) problems.push(`${at}: the low price is above the high price`);
    if (p.voltage && volts(p.voltage).some((v) => v > MAX_VOLTS))
      problems.push(`${at}: battery-only, low voltage: at most ${MAX_VOLTS} V`);
    if (p.battery === 'coin' || p.battery === 'button')
      problems.push(`${at}: never coin or button cells (dangerous if swallowed)`);
    if (p.battery === 'lipo' && (p.min_grade === undefined || p.min_grade < 7))
      problems.push(`${at}: LiPo only in the Senior Phase: set min_grade 7 or more`);
    if (p.machine && !known.machines.has(p.machine))
      problems.push(`${at}: Machines topic "${p.machine}" not found`);
    if (p.electronic && !known.electronics.has(p.electronic))
      problems.push(`${at}: Electronics topic "${p.electronic}" not found`);
    for (const link of p.buy ?? []) {
      const problem = buyLinkProblem(link, known.stores ?? new Map());
      if (problem) problems.push(`${at}: buy: ${problem}`);
      if (link.checked > today) problems.push(`${at}: buy: ${link.url} checked in the future`);
    }
    if (new Set((p.buy ?? []).map((l) => l.store)).size !== (p.buy ?? []).length)
      problems.push(`${at}: buy: one link per shop`);
    if (p.ai_generated && p.reviewed_by === undefined)
      problems.push(`${at}: AI-sourced: give reviewed_by (null until a person checks it)`);
    if (p.tier === 'avoid' && p.microbit !== 'no')
      problems.push(`${at}: a part to avoid says why: set microbit "no"`);
    if (p.checked > today) problems.push(`${at}: checked on a date in the future`);
    else if (daysBetween(p.checked, today) > PRICE_MAX_AGE_DAYS)
      warnings.push(`${at}: price checked ${p.checked}, over 12 months ago: due for a price check`);
  });
  return { problems, warnings };
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * Shown to visitors (CAT-a): a part nobody checked yet (`reviewed_by: null`) shows on the drafts
 * preview only. Entries without the field were checked when their pull request was reviewed.
 */
export const partShown = (p: Pick<Part, 'reviewed_by'>, showDrafts: boolean): boolean =>
  showDrafts || p.reviewed_by !== null;

/**
 * What a lesson may name (CAT-a): a published lesson only parts a person has checked, and a lesson
 * for the micro:bit no part marked `microbit: "no"` (a 5 V signal back can damage the board).
 */
export function lessonPartProblems(
  lesson: { id: string; status: string; controllers: readonly string[]; parts: readonly string[] },
  catalogue: ReadonlyMap<string, Pick<Part, 'reviewed_by' | 'microbit'>>
): string[] {
  const problems: string[] = [];
  const forMicrobit = lesson.controllers.some((c) => c.startsWith('microbit'));
  for (const id of new Set(lesson.parts)) {
    const part = catalogue.get(id);
    if (!part) continue;
    if (lesson.status === 'published' && part.reviewed_by === null)
      problems.push(
        `${lesson.id}: part "${id}" is not checked yet: published lessons name checked parts only`
      );
    if (forMicrobit && part.microbit === 'no')
      problems.push(`${lesson.id}: part "${id}" is not for the micro:bit (microbit: "no")`);
  }
  return problems;
}

/** One line of "What you need". */
export interface NeedLine {
  item: string;
  qty: number;
  substitute?: string | undefined;
  part?: Part | undefined;
}

/** Rand totals for one learner's set: with stand-ins, and with real parts (§2.2). */
export function totals(lines: readonly NeedLine[]): {
  standIns: [number, number];
  real: [number, number];
  unpriced: number;
} {
  const standIns: [number, number] = [0, 0];
  const real: [number, number] = [0, 0];
  let unpriced = 0;
  for (const l of lines) {
    if (!l.part) {
      unpriced++;
      continue;
    }
    const [lo, hi] = l.part.zar;
    real[0] += lo * l.qty;
    real[1] += hi * l.qty;
    // A stand-in is free or found at home; without one, the real part is needed either way.
    if (!l.substitute) {
      standIns[0] += lo * l.qty;
      standIns[1] += hi * l.qty;
    }
  }
  const round = (n: number) => Math.round(n);
  return {
    standIns: [round(standIns[0]), round(standIns[1])],
    real: [round(real[0]), round(real[1])],
    unpriced
  };
}

/** "R0–R10", or "R15" when low and high are the same. */
export const randRange = ([lo, hi]: [number, number]): string =>
  lo === hi ? `R${lo}` : `R${lo}–R${hi}`;

/**
 * A part the community project library accepts (project library spec §4b, PL-18): nothing over
 * 6 V and no coin, button or lithium cells. The share form offers only these; the AI judge's gate
 * checks the same rule again on the service.
 */
export function shareablePart(part: Pick<Part, 'voltage' | 'battery'>): boolean {
  if (part.battery && ['coin', 'button', 'lipo'].includes(part.battery)) return false;
  return !part.voltage || volts(part.voltage).every((v) => v <= MAX_VOLTS);
}
