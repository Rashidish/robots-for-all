// Nuggets in Machines (docs/specs/nuggets.md NG-1, NG-i2): a Nugget with `"tool": "machines"` is
// one of a Machines topic's Try it challenges (machines spec TI-10 to TI-13), opened on the topic's
// page with its first target set (the class link a teacher shares, TI-10). Its three goals are the
// Try it's own stars (TI-12): it's solved, solved within the challenge's slider changes, and with
// the prediction before it right. They are read from the stars Try it keeps on the phone
// (`rfa-tryit-stars`), so nothing new is stored.
import { z } from 'astro/zod';
import { BANDS, NUGGET_ID, sharedProblems, type NuggetKnown } from './schema';

export const machineNuggetSchema = z
  .object({
    id: z.string().regex(NUGGET_ID, 'Nugget ids are lower-case words joined by "-", no numbers'),
    tool: z.literal('machines'),
    /** The Machines topic (content/machines/<id>) whose Try it has the challenge. */
    topic: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    /** The Try it challenge's id (unique across every Try it, TI-14). */
    challenge: z.string().regex(/^[a-z]+(_[a-z]+)*$/),
    band: z.enum(BANDS),
    team: z.boolean().default(false),
    caps: z.array(z.string()).default([]),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();

export type MachineNugget = z.infer<typeof machineNuggetSchema>;

export const isMachinesFile = (raw: unknown): boolean =>
  typeof raw === 'object' && raw !== null && (raw as { tool?: unknown }).tool === 'machines';

/** A Try it challenge, as the build knows it. */
export interface ChallengeFact {
  topic: string;
  /** Whether its topic's Try it is published. */
  published: boolean;
  targets: readonly number[];
  /** Slider changes for the second star. */
  changes: number;
}

export interface MachineNuggetKnown extends Pick<NuggetKnown, 'folder' | 'words' | 'caps'> {
  /** Every Try it challenge by id. */
  challenges: ReadonlyMap<string, ChallengeFact>;
}

/** Problems that fail the build for one Machines Nugget (raw JSON from its folder). */
export function machineNuggetProblems(raw: unknown, known: MachineNuggetKnown): string[] {
  const at = `nugget "${known.folder}"`;
  const parsed = machineNuggetSchema.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `${at}: ${i.path.join('.')}: ${i.message}`);
  const n = parsed.data;
  const problems: string[] = [];
  const c = known.challenges.get(n.challenge);
  if (!c) problems.push(`${at}: challenge "${n.challenge}" is in no Try it in content/machines`);
  else {
    if (c.topic !== n.topic)
      problems.push(`${at}: challenge "${n.challenge}" is in "${c.topic}", not "${n.topic}"`);
    if (n.status === 'published' && !c.published)
      problems.push(
        `${at}: a published Nugget can only use a published Try it ("${c.topic}" is not)`
      );
  }
  problems.push(...sharedProblems(n, known));
  return problems;
}

/** The topic page with the challenge started at its first target (the class link, TI-10). */
export function machineNuggetHref(n: MachineNugget, c: ChallengeFact): string {
  const q = new URLSearchParams({ tryit: n.challenge, target: String(c.targets[0] ?? 0) });
  return `/machines/${n.topic}/?${q.toString()}#tryit-title`;
}

/** The Try it's stars (0–3) as the three goals: solved, within the changes, predicted right. */
export const tryItGoals = (stars: number) => ({
  works: stars >= 1,
  short: stars >= 2,
  everyMap: stars >= 3
});
