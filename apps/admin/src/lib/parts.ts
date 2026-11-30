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

/** A new part (§2.5 "Add a part"): its catalogue entry and its English name. */
export function withNewPart(
  cat: Catalogue,
  part: Part,
  name: string
): { next: Catalogue; problems: string[] } {
  const problems: string[] = [];
  if (!PART_ID.test(part.id))
    problems.push('the id is lower-case words joined by "-", like hobby-motor');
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

/** The same checks as the public build; topics are the ids that exist now. */
export const checkCatalogue = (
  cat: Catalogue,
  today: string,
  topics: { machines: ReadonlySet<string>; electronics: ReadonlySet<string> }
) => catalogueProblems(cat, today, topics);
