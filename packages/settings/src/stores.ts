// Where to buy (robot-parts-next spec §2.6): the shops list, content/parts/stores.json. Each shop
// once: name, web address, kind (our own shop first, then partners, then other shops) and the date
// checked. Catalogue parts link to shops by id (`buy`). Links are plain addresses on the shop's own
// site: no referral or affiliate codes, no tracking. A shop shows on the live site only once a
// person has checked it (`reviewed_by`); AI-drafted shops show on the drafts preview only.
import { z } from 'astro/zod';

export const STORE_ID = /^[a-z]+(-[a-z]+)*$/;
export const STORE_KINDS = ['robots-for-all', 'partner', 'general'] as const;
/** Query words that mark a referral, affiliate or tracking code: never allowed in a buy link. */
const TRACKING =
  /^(utm_.*|ref|referrer|referral|aff|affiliate|affid|aff_id|partner|tag|clickid|gclid|fbclid)$/i;

export const storeSchema = z
  .object({
    id: z.string().regex(STORE_ID, 'shop ids are lower-case words joined by "-"'),
    name: z.string().min(2),
    url: z.string().url(),
    kind: z.enum(STORE_KINDS),
    /** YYYY-MM-DD a person (or the AI draft) last checked the shop. */
    checked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    ai_generated: z.boolean(),
    /** Who checked the shop is real and suitable; null until then (shown on the drafts preview only). */
    reviewed_by: z.string().min(2).nullable()
  })
  .strict();

export type Store = z.infer<typeof storeSchema>;

export const buyLinkSchema = z
  .object({
    store: z.string().regex(STORE_ID),
    url: z.string().url(),
    checked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  })
  .strict();

export type BuyLink = z.infer<typeof buyLinkSchema>;

const host = (url: string) => new URL(url).hostname.replace(/^www\./, '');

/** A problem with one buy link, or null: https, on the shop's own site, no tracking codes. */
export function buyLinkProblem(link: BuyLink, stores: ReadonlyMap<string, Store>): string | null {
  const store = stores.get(link.store);
  if (!store) return `shop "${link.store}" is not in content/parts/stores.json`;
  const u = new URL(link.url);
  if (u.protocol !== 'https:') return `${link.url}: links must start with https://`;
  if (host(link.url) !== host(store.url)) return `${link.url}: not on ${store.name}'s site`;
  const bad = [...u.searchParams.keys()].find((k) => TRACKING.test(k));
  if (bad) return `${link.url}: no referral, affiliate or tracking codes ("${bad}")`;
  return null;
}

/** Problems that fail the build in the shops list. */
export function storesProblems(
  raw: unknown,
  today: string
): { stores: Store[]; problems: string[] } {
  const problems: string[] = [];
  const parsed = z
    .object({ stores: z.array(z.unknown()) })
    .strict()
    .safeParse(raw);
  if (!parsed.success) return { stores: [], problems: ['stores.json must be { "stores": [...] }'] };
  const stores: Store[] = [];
  parsed.data.stores.forEach((item, i) => {
    const r = storeSchema.safeParse(item);
    if (!r.success) {
      for (const issue of r.error.issues)
        problems.push(`stores[${i}].${issue.path.join('.')}: ${issue.message}`);
      return;
    }
    const s = r.data;
    if (stores.some((x) => x.id === s.id)) problems.push(`shop "${s.id}": listed twice`);
    if (new URL(s.url).protocol !== 'https:')
      problems.push(`shop "${s.id}": the address must start with https://`);
    if (s.checked > today) problems.push(`shop "${s.id}": checked on a date in the future`);
    stores.push(s);
  });
  return { stores, problems };
}

/** Shops in the order lists show them: our own shop first, then partners, then others, by name. */
export const storeOrder = (a: Store, b: Store): number =>
  STORE_KINDS.indexOf(a.kind) - STORE_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name);

/** Shops a visitor may see: checked ones, or every shop on the drafts preview. */
export const visibleStores = (stores: readonly Store[], showDrafts: boolean): Store[] =>
  stores.filter((s) => showDrafts || s.reviewed_by !== null).sort(storeOrder);
