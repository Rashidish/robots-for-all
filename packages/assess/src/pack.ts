// Policy packs (docs/specs/assessment.md §4.3, FR-P1): the formal assessment rules for a phase and
// school year, as data. Every rule carries its source and whether it is confirmed or still pending,
// so a change of weighting is a reviewed content change, never a code release. The calculation
// engine (ASM-5) reads the same file on the phone and the server.
//
// content/assessment-packs/<phase>/<year>.json, checked by this file's tests (a bad pack fails
// CI) and by the back office before it opens a pull request.
import { z } from 'astro/zod';

export const PHASES = ['foundation', 'intermediate', 'senior'] as const;
export type Phase = (typeof PHASES)[number];
/** The grades of each phase (Grade R is 0). */
export const PHASE_GRADES: Record<Phase, readonly number[]> = {
  foundation: [0, 1, 2, 3],
  intermediate: [4, 5, 6],
  senior: [7, 8, 9]
};

/** Where a rule comes from, in the order of precedence of §2.2 (first wins). */
export const PRECEDENCE = ['dbe_circular', 'subject_caps', 'npa', 'provincial'] as const;

/** Confirmed, or pending until the pilot district confirms it (§2.4, step P1). */
const status = z.enum(['confirmed', 'pending']);

const source = z
  .object({
    /** Which kind of document (precedence §2.2). */
    kind: z.enum(PRECEDENCE),
    /** The document and the part of it, e.g. "CAPS Coding and Robotics IP, Table 4-9". */
    ref: z.string().min(5).max(200),
    status,
    /** Why it is pending, or anything a reviewer should know. */
    note: z.string().max(400).optional()
  })
  .strict();
export type Source = z.infer<typeof source>;

export const TASK_TYPES = [
  'test',
  'examination',
  'practical',
  'project',
  'mini_practical',
  'observation'
] as const;

const slot = z
  .object({
    /** Stable id the programme and markbook refer to, e.g. "t1-test". */
    id: z.string().regex(/^t[1-4]-[a-z]+(-[a-z]+)*$/, 'slot ids look like t1-test'),
    type: z.enum(TASK_TYPES),
    /** CAPS areas a practical must cover, e.g. C.2 coding, R.5–R.7 robotics artefacts. */
    covers: z.array(z.string().regex(/^[CRD]\.\d{1,2}$/)).default([]),
    /** Robotics practicals may be done and assessed in pairs (Table 4-12). */
    pairs_allowed: z.boolean().default(false)
  })
  .strict();

const term = z
  .object({
    term: z.number().int().min(1).max(4),
    slots: z.array(slot)
  })
  .strict();

/** A part of a mark: a slot, or a group of parts. Weights are relative to their siblings. */
export interface Part {
  weight: number;
  label: string;
  slot?: string | undefined;
  parts?: Part[] | undefined;
}
const part: z.ZodType<Part> = z.lazy(() =>
  z
    .object({
      weight: z.number().positive(),
      label: z.string().min(2).max(80),
      slot: z.string().optional(),
      parts: z.array(part).min(1).optional()
    })
    .strict()
    .refine(
      (p) => (p.slot === undefined) !== (p.parts === undefined),
      'a part is a slot or a group'
    )
);

const scheme = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    label: z.string().min(5).max(120),
    /** Exactly one scheme in a pack is the default; the others are stored alternatives. */
    default: z.boolean(),
    source,
    /** The term layout: which tasks in which term. */
    terms: z.array(term).length(4),
    /** How the year (promotion) mark is made from the slots. */
    year_mark: z.array(part).min(1),
    /** Where the term layout and the year mark weights come from, if different. */
    layout_source: source.optional()
  })
  .strict();
export type Scheme = z.infer<typeof scheme>;

const level = z
  .object({
    level: z.number().int().min(1).max(7),
    min: z.number().int().min(0).max(100),
    max: z.number().int().min(0).max(100)
  })
  .strict();

export const packSchema = z
  .object({
    format: z.literal('robot-for-all-assessment-pack'),
    phase: z.enum(PHASES),
    /** The school year it is for. */
    year: z.number().int().min(2026).max(2100),
    grades: z.array(z.number().int().min(0).max(12)).min(1),
    /** Bumped on every change; logged with every AI finding (H-3). */
    version: z.string().regex(/^\d+\.\d+$/),
    /** Formal tasks with marks, or observation only (Foundation Phase). */
    kind: z.enum(['marks', 'observation']),
    schemes: z.array(scheme),
    /** The 7-level reporting scale (marks packs). */
    reporting: z
      .object({ source, levels: z.array(level).length(7) })
      .strict()
      .optional(),
    /** Observation packs: where the record comes from. */
    observation: z
      .object({
        source,
        /** Grades recorded with Junior's "seen / not yet" observations. */
        junior_grades: z.array(z.number().int().min(0).max(2)),
        note: z.string().max(400)
      })
      .strict()
      .optional(),
    /** Rubrics from content/assessment-packs/rubrics/ that go with this pack. */
    rubrics: z.array(z.string().regex(/^[a-z]+(-[a-z]+)*$/)),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();
export type Pack = z.infer<typeof packSchema>;

/** Every slot a part names, in order. */
function partSlots(parts: readonly Part[]): string[] {
  return parts.flatMap((p) => (p.slot !== undefined ? [p.slot] : partSlots(p.parts ?? [])));
}

/**
 * Each slot's share of the year mark, in percent: weights are relative to their siblings, so a
 * slot's share is the product of its and its groups' shares. Sums to 100.
 */
export function slotShares(s: Pick<Scheme, 'year_mark'>): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (parts: readonly Part[], share: number) => {
    const total = parts.reduce((a, p) => a + p.weight, 0);
    for (const p of parts) {
      const mine = (share * p.weight) / total;
      if (p.slot !== undefined) out.set(p.slot, (out.get(p.slot) ?? 0) + mine);
      else walk(p.parts ?? [], mine);
    }
  };
  walk(s.year_mark, 100);
  return out;
}

/** The top-level split of the year mark in percent, e.g. { SBA: 60, Examination: 40 }. */
export function topSplit(s: Pick<Scheme, 'year_mark'>): Record<string, number> {
  const total = s.year_mark.reduce((a, p) => a + p.weight, 0);
  return Object.fromEntries(s.year_mark.map((p) => [p.label, (100 * p.weight) / total]));
}

export interface PackContext {
  /** The file's folder (phase) and name (year), from content/assessment-packs/<phase>/<year>.json. */
  folder: string;
  file: string;
  /** Rubric ids that exist. */
  rubrics: ReadonlySet<string>;
}

/** Problems that fail CI: the schema, the file's place, grades, slots and weights, rubrics. */
export function packProblems(raw: unknown, ctx: PackContext): string[] {
  const where = `${ctx.folder}/${ctx.file}`;
  const parsed = packSchema.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `${where}: ${i.path.join('.')}: ${i.message}`);
  const p = parsed.data;
  const problems: string[] = [];
  const say = (m: string) => problems.push(`${where}: ${m}`);
  if (p.phase !== ctx.folder) say(`phase "${p.phase}" is in the folder "${ctx.folder}"`);
  if (`${p.year}.json` !== ctx.file) say(`year ${p.year} is in the file "${ctx.file}"`);
  const allowed = new Set(PHASE_GRADES[p.phase]);
  for (const g of p.grades) if (!allowed.has(g)) say(`grade ${g} is not in the ${p.phase} phase`);
  if (p.status === 'published' && !p.reviewed_by) say('a published pack needs reviewed_by');
  for (const r of p.rubrics) if (!ctx.rubrics.has(r)) say(`rubric "${r}" does not exist`);

  if (p.kind === 'marks') {
    if (!p.reporting) say('a marks pack needs the reporting scale');
    if (p.schemes.length === 0) say('a marks pack needs at least one scheme');
  } else {
    if (!p.observation) say('an observation pack needs "observation"');
  }
  if (p.schemes.length > 0 && p.schemes.filter((s) => s.default).length !== 1)
    say('exactly one scheme is the default');

  if (p.reporting) {
    const levels = [...p.reporting.levels].sort((a, b) => a.min - b.min);
    let next = 0;
    levels.forEach((l, i) => {
      if (l.level !== i + 1) say(`reporting levels run 1 to 7 from the lowest marks`);
      if (l.min !== next) say(`reporting level ${l.level} starts at ${l.min}, not ${next}`);
      if (l.max < l.min) say(`reporting level ${l.level} ends before it starts`);
      next = l.max + 1;
    });
    if (next !== 101) say('the reporting levels must end at 100');
  }

  const ids = new Set<string>();
  for (const s of p.schemes) {
    if (ids.has(s.id)) say(`scheme "${s.id}" appears twice`);
    ids.add(s.id);
    const slots = new Map<string, number>();
    s.terms.forEach((t, i) => {
      if (t.term !== i + 1) say(`scheme "${s.id}": terms must run 1 to 4`);
      for (const sl of t.slots) {
        if (slots.has(sl.id)) say(`scheme "${s.id}": slot "${sl.id}" appears twice`);
        if (!sl.id.startsWith(`t${t.term}-`))
          say(`scheme "${s.id}": slot "${sl.id}" is in term ${t.term}`);
        slots.set(sl.id, t.term);
      }
    });
    const used = partSlots(s.year_mark);
    for (const u of used)
      if (!slots.has(u)) say(`scheme "${s.id}": the year mark uses "${u}", which no term has`);
    for (const id of slots.keys())
      if (p.kind === 'marks' && !used.includes(id))
        say(`scheme "${s.id}": slot "${id}" counts for nothing in the year mark`);
    if (new Set(used).size !== used.length) say(`scheme "${s.id}": a slot counts twice`);
    const total = [...slotShares(s).values()].reduce((a, b) => a + b, 0);
    if (used.length > 0 && Math.abs(total - 100) > 1e-9)
      say(`scheme "${s.id}": the year mark adds up to ${total}%`);
  }
  return problems;
}

/** The default scheme of a pack. */
export function defaultScheme(p: Pack): Scheme | undefined {
  return p.schemes.find((s) => s.default);
}
