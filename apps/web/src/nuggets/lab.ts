// Nuggets in the electronics lab (docs/specs/nuggets.md NG-1, NG-i1): a Nugget with `"tool": "lab"`
// opens a starting circuit (content/circuits) on its own page, and its goal is the circuit's own
// challenge (electronics lab EL-10: "the LED is lit", "no more than 20 mA", "safe"…). The same three
// goals as every Nugget (NG-3), read for a circuit: it works (every check of the circuit's goal
// met), it's short (in no more than the Nugget's wires) and it's tidy (no warnings from the lab:
// nothing left out, nothing the wrong way round). Results are kept on the phone with the other
// Nuggets' (progress.ts), the tidy goal in the place of "every map".
import { z } from 'astro/zod';
import { BANDS, NUGGET_ID, sharedProblems, type NuggetKnown } from './schema';
import { EMPTY, NUGGETS_KEY, readResults, type NuggetResult } from './progress';

export const labNuggetSchema = z
  .object({
    id: z.string().regex(NUGGET_ID, 'Nugget ids are lower-case words joined by "-", no numbers'),
    tool: z.literal('lab'),
    /** The starting circuit it opens (content/circuits/<id>.json), which must have a goal. */
    circuit: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    /** The most wires for the "short" star (NG-3). */
    short: z.number().int().min(1).max(40),
    band: z.enum(BANDS),
    /** A team level (NG-17): made for two. */
    team: z.boolean().default(false),
    caps: z.array(z.string()).default([]),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();

export type LabNugget = z.infer<typeof labNuggetSchema>;

/** Whether a Nugget file is for the lab (the others are the simulator's). */
export const isLabFile = (raw: unknown): boolean =>
  typeof raw === 'object' && raw !== null && (raw as { tool?: unknown }).tool === 'lab';

export interface LabNuggetKnown extends Pick<NuggetKnown, 'folder' | 'words' | 'caps'> {
  /** Every circuit: whether it's published and whether it has a goal. */
  circuits: ReadonlyMap<string, { published: boolean; goal: boolean }>;
}

/** Problems that fail the build for one lab Nugget (raw JSON from its folder). */
export function labNuggetProblems(raw: unknown, known: LabNuggetKnown): string[] {
  const at = `nugget "${known.folder}"`;
  const parsed = labNuggetSchema.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `${at}: ${i.path.join('.')}: ${i.message}`);
  const n = parsed.data;
  const problems: string[] = [];
  const circuit = known.circuits.get(n.circuit);
  if (!circuit) problems.push(`${at}: circuit "${n.circuit}" not found in content/circuits`);
  else {
    if (!circuit.goal)
      problems.push(`${at}: circuit "${n.circuit}" has no goal, so nothing says when it works`);
    if (n.status === 'published' && !circuit.published)
      problems.push(
        `${at}: a published Nugget can only use published circuits ("${n.circuit}" is not)`
      );
  }
  problems.push(...sharedProblems(n, known));
  return problems;
}

/** The names the lab's goals are kept under, so the stars read them like a world and a map. */
export const LAB_OWN = 'lab';
export const LAB_TIDY = 'tidy';

/** The event the lab sends on the page each time its circuit meets every check of its goal. */
export const LAB_WORKS_EVENT = 'rfa-lab-works';

/** What the lab says each time the circuit meets its goal (CircuitLab's `rfa-lab-works`). */
export interface LabRun {
  works: boolean;
  wires: number;
  /** No warnings from the lab. */
  tidy: boolean;
}

/** The result after one more check of the circuit: goals once reached stay reached. */
export function addLabRun(prev: NuggetResult, run: LabRun, short: number): NuggetResult {
  const maps = [...prev.maps];
  if (run.works && !maps.includes(LAB_OWN)) maps.push(LAB_OWN);
  if (run.works && run.tidy && !maps.includes(LAB_TIDY)) maps.push(LAB_TIDY);
  return {
    tries: prev.tries + 1,
    works: prev.works || run.works,
    short: prev.short || (run.works && run.wires <= short),
    maps,
    best: run.works ? (prev.best === null ? run.wires : Math.min(prev.best, run.wires)) : prev.best
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Records a lab check and returns the Nugget's new result (kept on the phone where it can be). */
export function recordLabRun(
  storage: Store | null,
  id: string,
  run: LabRun,
  short: number
): NuggetResult {
  const all = readResults(storage);
  const next = addLabRun(all[id] ?? EMPTY, run, short);
  try {
    storage?.setItem(NUGGETS_KEY, JSON.stringify({ ...all, [id]: next }));
  } catch {
    // Storage full or blocked: the stars still show for this visit.
  }
  return next;
}
