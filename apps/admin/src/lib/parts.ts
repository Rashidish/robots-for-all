// Shop → Price list (robot-parts-next spec §2.5): the parts catalogue as the shop manager sees
// it. Every change is checked with the same rules as the public build (packages/settings/src/
// parts.ts) and saved as one pull request, which a reviewer merges after CI; each save is in the
// audit log. No supplier logins, live prices or money here.
import { prettyJson } from '../../../../packages/settings/src/json';
import {
  catalogueProblems,
  type Part,
  PART_ID,
  PRICE_MAX_AGE_DAYS
} from '../../../../packages/settings/src/parts';
import type { Store } from '../../../../packages/settings/src/stores';

export const CATALOGUE_PATH = 'content/parts/catalogue.json';
export const ENGLISH_WORDS_PATH = 'content/i18n/en.json';

export interface Catalogue {
  parts: Part[];
}

/** The i18n key holding a part's name. */
export const nameKey = (id: string) => `part_${id.replace(/-/g, '_')}_name`;

/** Over 12 months since the price was checked. */
export const dueForCheck = (p: Pick<Part, 'checked'>, today: string): boolean =>
  (Date.parse(today) - Date.parse(p.checked)) / 86_400_000 > PRICE_MAX_AGE_DAYS;

export interface PriceRow {
  id: string;
  low: number;
  high: number;
  checked: string;
}

/**
 * A price list (CSV: part id, low, high, date checked; a header line is allowed). Rejects unknown
 * ids, a low above a high, and a date in the future (§2.5).
 */
export function parsePriceList(
  text: string,
  known: ReadonlySet<string>,
  today: string
): { rows: PriceRow[]; problems: string[] } {
  const rows: PriceRow[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  text
    .replace(/\r/g, '')
    .split('\n')
    .forEach((line, i) => {
      const cells = line.split(',').map((c) => c.trim());
      if (cells.every((c) => c === '')) return;
      const at = `line ${i + 1}`;
      if (i === 0 && !/\d/.test(cells[1] ?? '')) return; // a header line
      const [id = '', lowText = '', highText = '', checked = ''] = cells;
      const low = Number(lowText);
      const high = Number(highText);
      if (cells.length !== 4) return void problems.push(`${at}: give part id, low, high, date`);
      if (!known.has(id)) return void problems.push(`${at}: no part "${id}" in the catalogue`);
      if (seen.has(id)) return void problems.push(`${at}: "${id}" is listed twice`);
      if (!Number.isFinite(low) || !Number.isFinite(high) || low < 0 || high < 0)
        return void problems.push(`${at}: prices are rand amounts, like 15 and 25`);
      if (low > high) return void problems.push(`${at}: the low price is above the high price`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(checked) || Number.isNaN(Date.parse(checked)))
        return void problems.push(`${at}: the date is YYYY-MM-DD, like ${today}`);
      if (checked > today) return void problems.push(`${at}: the date checked is in the future`);
      seen.add(id);
      rows.push({ id, low, high, checked });
    });
  return { rows, problems };
}

export interface PriceChange {
  id: string;
  before: { zar: [number, number]; checked: string };
  after: { zar: [number, number]; checked: string };
}

/** The catalogue with new prices, and each change side by side (unchanged rows are left out). */
export function withPrices(
  cat: Catalogue,
  rows: readonly PriceRow[]
): { next: Catalogue; changes: PriceChange[] } {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const changes: PriceChange[] = [];
  const parts = cat.parts.map((p) => {
    const r = byId.get(p.id);
    if (!r) return p;
    const after = { zar: [r.low, r.high] as [number, number], checked: r.checked };
    if (p.zar[0] === r.low && p.zar[1] === r.high && p.checked === r.checked) return p;
    changes.push({ id: p.id, before: { zar: p.zar, checked: p.checked }, after });
    return { ...p, ...after };
  });
  return { next: { parts }, changes };
}

/**
 * A person checked an AI-sourced part (CAT-a): its price, voltage, tier and micro:bit fit are right,
 * so it shows on the live site from the next build. Refused for a part that needs no check.
 */
export function withPartChecked(
  cat: Catalogue,
  id: string,
  reviewer: string
): { next: Catalogue; problems: string[] } {
  const part = cat.parts.find((p) => p.id === id);
  if (!part) return { next: cat, problems: [`no part "${id}" in the catalogue`] };
  if (part.reviewed_by !== null) return { next: cat, problems: [`"${id}" needs no check`] };
  if (reviewer.trim().length < 2) return { next: cat, problems: ['give your reviewer name'] };
  return {
    next: {
      parts: cat.parts.map((p) => (p.id === id ? { ...p, reviewed_by: reviewer.trim() } : p))
    },
    problems: []
  };
}

/** A new part (§2.5 "Add a part"): its catalogue entry and its English name. */
export function withNewPart(
  cat: Catalogue,
  part: Part,
  name: string
): { next: Catalogue; problems: string[] } {
  const problems: string[] = [];
  if (!PART_ID.test(part.id))
    problems.push('the id is lower-case words joined by "-", like hobby-motor or ultrasonic-3v');
  if (cat.parts.some((p) => p.id === part.id))
    problems.push(`there is already a part "${part.id}"`);
  if (name.trim().length < 2) problems.push('give the part a name');
  return { next: { parts: [...cat.parts, part] }, problems };
}

/** Retiring a part (§2.5): only when nothing uses it; otherwise what still uses it. */
export function withoutPart(
  cat: Catalogue,
  id: string,
  usedBy: readonly string[]
): { next: Catalogue; problems: string[] } {
  if (usedBy.length > 0)
    return { next: cat, problems: [`"${id}" is still used by: ${usedBy.join(', ')}`] };
  return { next: { parts: cat.parts.filter((p) => p.id !== id) }, problems: [] };
}

/** Which lesson files name a part (`part: <id>` in their parts list). */
export function lessonsUsing(
  id: string,
  lessons: readonly { id: string; text: string }[]
): string[] {
  const safe = id.replace(/[\\^$.*+?()[\]{}|-]/g, '\\$&');
  const re = new RegExp(`\\bpart:\\s*${safe}\\s*[,}]`);
  return lessons.filter((l) => re.test(l.text)).map((l) => l.id);
}

/** The English words file with a part's name added (or removed), sorted as on disk. */
export function wordsWith(englishWords: string, id: string, name: string | null): string {
  const key = nameKey(id);
  const words = Object.fromEntries(
    Object.entries(JSON.parse(englishWords) as Record<string, string>).filter(([k]) => k !== key)
  );
  if (name !== null) words[key] = name.trim();
  return prettyJson(words);
}

export const catalogueText = (cat: Catalogue): string => prettyJson(cat);

/** The same checks as the public build; topics are the ids that exist now, shops the shops list. */
export const checkCatalogue = (
  cat: Catalogue,
  today: string,
  topics: { machines: ReadonlySet<string>; electronics: ReadonlySet<string> },
  stores: readonly Store[] = []
) => catalogueProblems(cat, today, { ...topics, stores: new Map(stores.map((s) => [s.id, s])) });

// ---- Where to buy (spec §2.6): the shops list and each part's buy links. ----

export const STORES_PATH = 'content/parts/stores.json';

export interface StoreList {
  stores: Store[];
}

export const storesText = (list: StoreList): string => prettyJson(list);

/** The shops list with a shop added, or replaced when the id exists (a changed shop is unchecked). */
export function withStore(list: StoreList, store: Store): StoreList {
  const i = list.stores.findIndex((s) => s.id === store.id);
  const stores = [...list.stores];
  if (i < 0) stores.push(store);
  else stores[i] = store;
  return { stores };
}

/** A person checked the shop is real and suitable: it shows on the live site from the next build. */
export function withStoreChecked(
  list: StoreList,
  id: string,
  reviewer: string,
  today: string
): StoreList {
  return {
    stores: list.stores.map((s) =>
      s.id === id ? { ...s, reviewed_by: reviewer, checked: today } : s
    )
  };
}

/** The shops list without a shop: refused while a part still links to it. */
export function withoutStore(
  list: StoreList,
  id: string,
  cat: Catalogue
): { next: StoreList; problems: string[] } {
  const users = cat.parts.filter((p) => p.buy?.some((l) => l.store === id)).map((p) => p.id);
  if (users.length)
    return {
      next: list,
      problems: [`still linked from: ${users.join(', ')}. Remove those links first.`]
    };
  return { next: { stores: list.stores.filter((s) => s.id !== id) }, problems: [] };
}

/** The catalogue with one part's link at one shop set (added or replaced), or removed (url null). */
export function withBuyLink(
  cat: Catalogue,
  partId: string,
  store: string,
  url: string | null,
  today: string
): Catalogue {
  return {
    parts: cat.parts.map((p) => {
      if (p.id !== partId) return p;
      const others = (p.buy ?? []).filter((l) => l.store !== store);
      const buy = url ? [...others, { store, url: url.trim(), checked: today }] : others;
      const next: Part = { ...p, buy };
      if (!buy.length) delete next.buy;
      return next;
    })
  };
}

export type LinkResult = 'ok' | 'broken' | 'unsure';

/**
 * Opens every buy link once (spec §2.6: "a monthly back-office check"). Broken: the page is gone
 * (404, 410) or the site doesn't answer. Unsure: the shop refused an automatic check (e.g. 403),
 * so a person opens it. Several links to one address are checked once.
 */
export async function checkLinks(
  urls: readonly string[],
  open: (url: string) => Promise<number>,
  together = 6
): Promise<Map<string, LinkResult>> {
  const results = new Map<string, LinkResult>();
  const queue = [...new Set(urls)];
  const worker = async () => {
    for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
      let result: LinkResult;
      try {
        const status = await open(url);
        result =
          status >= 200 && status < 400
            ? 'ok'
            : status === 404 || status === 410
              ? 'broken'
              : 'unsure';
      } catch {
        result = 'broken';
      }
      results.set(url, result);
    }
  };
  await Promise.all(Array.from({ length: together }, worker));
  return results;
}
