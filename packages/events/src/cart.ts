// The self-service cart (event builder EV-53, EV-54, EV-55, EV-61): starters that pre-fill a
// sensible cart, and the automatic checks on what is chosen. Blocks a choice needs are added
// with a note; blocks that can't be used together are flagged and must be resolved; one round
// has one scoring block; blocks that touch children's data show their fixed rules (EV-61), which
// their schemas already enforce, so no organiser can turn them off.
import { z } from 'astro/zod';
import { LIBRARY, type Block } from './blocks';
import { SERVICE_ITEMS } from './services';

/** Services that need another item (blocks say so themselves with `requires`). */
const SERVICE_NEEDS: Record<string, readonly string[]> = {
  door_sales: ['tickets'],
  qr_check_in: ['check_in']
};

/** Blocks that collect or show children's data, each with its fixed rules (EV-61): each block says so itself. */
export const CHILD_DATA_BLOCKS: readonly string[] = [
  ...new Set(LIBRARY.filter((b) => b.children).map((b) => b.id))
];

/** The newest version of each block in the library. */
function newest(id: string): Block | undefined {
  return LIBRARY.filter((b) => b.id === id).sort((a, b) => b.version - a.version)[0];
}

const needsOf = (id: string): readonly string[] => newest(id)?.requires ?? SERVICE_NEEDS[id] ?? [];

/**
 * The scoring blocks among these items, a block that refines another one present (the project
 * rubric with the exhibition, EV-SF-g1) counted with it as one.
 */
export function scoringIn(ids: readonly string[]): string[] {
  return ids.filter((id) => {
    const b = newest(id);
    return b?.role === 'scoring' && !(b.refines !== undefined && ids.includes(b.refines));
  });
}

export interface CartCheck {
  /** Everything in the cart, the organiser's choices first, then what was added for them. */
  items: string[];
  /** Items added because a choice needs them: { id, for: the item that needs it }. */
  added: { id: string; for: string }[];
  /** Pairs that can't be in one event: the organiser removes one of each. */
  clashes: [string, string][];
  /** Scoring blocks chosen: an event has at most one (none for a workshop or a talk). */
  scoring: string[];
  /** Blocks in the cart that touch children's data (their fixed rules show). */
  childData: string[];
}

/** Checks a cart: adds what the choices need, flags clashes and more than one scoring block. */
export function checkCart(chosen: readonly string[]): CartCheck {
  const known = new Set(SERVICE_ITEMS.map((s) => s.id));
  const items = [...new Set(chosen)].filter((id) => known.has(id));
  const added: { id: string; for: string }[] = [];
  for (let i = 0; i < items.length; i++) {
    const id = items[i] ?? '';
    for (const need of needsOf(id))
      if (known.has(need) && !items.includes(need)) {
        items.push(need);
        added.push({ id: need, for: id });
      }
  }
  const clashes: [string, string][] = [];
  for (const id of items)
    for (const x of newest(id)?.excludes ?? [])
      if (items.includes(x) && !clashes.some(([a, b]) => a === x && b === id))
        clashes.push([id, x]);
  const scoring = scoringIn(items);
  const childData = items.filter((id) => CHILD_DATA_BLOCKS.includes(id));
  return { items, added, clashes, scoring, childData };
}

/** Is the cart ready to order: no clashes and at most one scoring block. */
export const cartReady = (c: CartCheck): boolean =>
  c.items.length > 0 && c.clashes.length === 0 && c.scoring.length <= 1;

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A starter: content/events/starters/<id>/starter.json (EV-53), reviewed like templates. */
export const Starter = z
  .object({
    id: z.string().regex(ID),
    title: z.string().min(1).max(80),
    about: z.string().min(1).max(300),
    /** Items in the cart to begin with (blocks and services by id). */
    items: z.array(z.string()).max(40),
    order: z.number().int().min(0).max(999),
    status: z.enum(['draft', 'in_review', 'published']),
    ai_generated: z.boolean(),
    reviewed_by: z.string().nullable()
  })
  .strict()
  .refine((s) => s.status !== 'published' || s.reviewed_by !== null, {
    message: 'a published starter needs reviewed_by',
    path: ['reviewed_by']
  });
export type Starter = z.infer<typeof Starter>;

/** Problems with a starter file: its shape, unknown items, and a cart that isn't ready. */
export function checkStarter(raw: unknown, folder?: string): string[] {
  const parsed = Starter.safeParse(raw);
  if (!parsed.success)
    return parsed.error.issues.map((i) => `${i.path.join('.') || '(file)'}: ${i.message}`);
  const s = parsed.data;
  const problems: string[] = [];
  if (folder !== undefined && folder !== s.id)
    problems.push(`id ${s.id} doesn't match its folder ${folder}`);
  const known = new Set(SERVICE_ITEMS.map((x) => x.id));
  for (const id of s.items) if (!known.has(id)) problems.push(`items: no such item ${id}`);
  if (new Set(s.items).size !== s.items.length) problems.push('items: each item once');
  const c = checkCart(s.items);
  if (c.added.length)
    problems.push(`items: add what they need (${c.added.map((a) => a.id).join(', ')})`);
  for (const [a, b] of c.clashes) problems.push(`items: ${a} can't be with ${b}`);
  if (c.scoring.length > 1) problems.push(`items: more than one scoring block`);
  return problems;
}
