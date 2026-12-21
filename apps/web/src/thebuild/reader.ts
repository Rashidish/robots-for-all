// The Build · for learners: reading issues (docs/specs/the-build.md TB-10 to TB-12). The shelf and
// an issue come from the database through /db/ (migration 0327); an issue opened once is kept in
// this device's cache so it reads with no signal, and the months opened are the shelf's
// "collected" issues. Nothing about reading is sent anywhere.
import { blank, type Learners, type PictureSlot } from '../../../../packages/thebuild/src/issue';
import { isSpecial, type Special } from '../../../../packages/thebuild/src/special';

export interface ShelfIssue {
  month: string;
  special: number;
  number: number | null;
  published_at: string;
  lang: string;
  cover_line: string | null;
  cover: string | null;
  cover_alt: string | null;
}

export interface BuildIssue {
  month: string;
  special: number;
  number: number | null;
  lang: string;
  /** The monthly issue's slots, or a special edition's (TB-21). */
  learners: Learners | Special;
  pictures: Partial<Record<PictureSlot, { src: string; alt: string }>>;
}

/**
 * What the magazine needs to draw an issue: the monthly slots (blank for a special edition), the
 * special edition if it is one, and its number of pages (8, or 4 for a special edition).
 */
export function edition(learners: Learners | Special): {
  monthly: Learners;
  special: Special | null;
  pages: 4 | 8;
} {
  return isSpecial(learners)
    ? { monthly: blank(), special: learners, pages: 4 }
    : { monthly: learners, special: null, pages: 8 };
}

/** The cache that keeps opened issues (never cleared by a new version of the site). */
export const ISSUE_CACHE = 'rfa-build-issues';
/** The months this device has opened, newest first: the shelf's collected issues. */
export const COLLECTED = 'rfa-build-collected';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "/build/2027-02/learners/" (or "/zu/build/2027-02/learners/", or ?month=) → "2027-02". */
export function monthFromAddress(path: string, search = ''): string | null {
  const m = /\/build\/(\d{4}-\d{2})(?:-s(\d))?\/learners\/?$/.exec(path);
  const month = m?.[1] ?? new URLSearchParams(search).get('month');
  return month && MONTH.test(month) ? month : null;
}

/** The special edition number in the address ("/build/2027-02-s1/learners/", or ?special=), else 0. */
export function specialFromAddress(path: string, search = ''): number {
  const m = /\/build\/\d{4}-\d{2}-s(\d)\/learners\/?$/.exec(path);
  const n = m?.[1] ?? new URLSearchParams(search).get('special') ?? '0';
  return /^[1-9]$/.test(n) ? Number(n) : 0;
}

/** The address of an issue in the flipbook. */
export function issueHref(prefix: string, month: string, special = 0): string {
  return `${prefix}/build/${month}${special ? `-s${special}` : ''}/learners/`;
}

/**
 * What a screen shows at once: one page on a phone; on a wider screen the cover alone, then the
 * facing pairs 2–3, 4–5 and 6–7, then the back cover alone, as the printed booklet opens.
 */
export function views(pages: number, spreads: boolean): number[][] {
  const all = Array.from({ length: pages }, (_, i) => i + 1);
  if (!spreads || pages < 3) return all.map((p) => [p]);
  const out: number[][] = [[1]];
  for (let p = 2; p < pages; p += 2) out.push(p + 1 < pages ? [p, p + 1] : [p]);
  out.push([pages]);
  return out;
}

/** The view that shows page p. */
export function viewOf(list: number[][], page: number): number {
  const i = list.findIndex((v) => v.includes(page));
  return i < 0 ? 0 : i;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const key = (month: string, special: number) => `${month}${special ? `-s${special}` : ''}`;

export function collected(store: Store | null): string[] {
  try {
    const list = JSON.parse(store?.getItem(COLLECTED) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Adds an issue to the device's collected issues. */
export function collect(store: Store | null, month: string, special = 0) {
  const k = key(month, special);
  const list = collected(store).filter((x) => x !== k);
  store?.setItem(COLLECTED, JSON.stringify([k, ...list].sort().reverse()));
}

export function isCollected(store: Store | null, month: string, special = 0): boolean {
  return collected(store).includes(key(month, special));
}

/** Slots on the shelf for the issues still to come this year (one a month). */
export function comingSlots(newest: string | undefined, today: Date): number {
  const year = today.getUTCFullYear();
  const from =
    newest && newest.startsWith(`${year}-`) ? Number(newest.slice(5, 7)) : today.getUTCMonth();
  return Math.max(0, 12 - from);
}

const post = (fetcher: typeof fetch, fn: string, token: string, body: unknown) =>
  fetcher(`/db/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });

export async function fetchShelf(fetcher: typeof fetch, token: string, lang: string) {
  const res = await post(fetcher, 'build_shelf', token, { p_lang: lang });
  if (res.status === 401 || res.status === 403) throw new Error('not-for-you');
  if (!res.ok) throw new Error(`shelf ${res.status}`);
  return (await res.json()) as ShelfIssue[];
}

/** One issue: from the database when online (and kept), else the copy kept on this device. */
export async function loadIssue(
  fetcher: typeof fetch,
  token: string | null,
  month: string,
  special: number,
  lang: string,
  cache: CacheStorage | null
): Promise<{ issue: BuildIssue | null; offline: boolean; forbidden?: boolean }> {
  const kept = `/build/${key(month, special)}/learners/issue.${lang}.json`;
  if (token) {
    try {
      const res = await post(fetcher, 'build_issue', token, {
        p_month: month,
        p_special: special,
        p_lang: lang
      });
      if (res.status === 401 || res.status === 403)
        return { issue: null, offline: false, forbidden: true };
      if (res.ok) {
        const issue = (await res.json()) as BuildIssue | null;
        if (issue && cache) {
          const store = await cache.open(ISSUE_CACHE);
          await store.put(
            kept,
            new Response(JSON.stringify(issue), { headers: { 'content-type': 'application/json' } })
          );
        }
        return { issue, offline: false };
      }
    } catch {
      // No signal: the kept copy below.
    }
  }
  const hit = cache ? await (await cache.open(ISSUE_CACHE)).match(kept) : undefined;
  return { issue: hit ? ((await hit.json()) as BuildIssue) : null, offline: true };
}

/** Does any "Learners who did it" story name a learner (TB-f)? */
export function namesLearners(issue: BuildIssue): boolean {
  return !isSpecial(issue.learners) && issue.learners.did.items.some((d) => d.learners.length > 0);
}

/**
 * The first names of the learners the issue names, from the certificate service while online
 * (TB-f2): only learners whose every parent said yes. Kept in memory only; nothing when offline
 * or on any failure, so the stories name the team and school.
 */
export async function fetchNames(
  fetcher: typeof fetch,
  token: string,
  issue: BuildIssue
): Promise<Record<string, string>> {
  try {
    const res = await fetcher('/cert/build-names', {
      method: 'POST',
      cache: 'no-store',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ month: issue.month, special: issue.special, lang: issue.lang })
    });
    if (!res.ok) return {};
    const body = (await res.json()) as { names?: unknown };
    const names = body.names;
    if (!names || typeof names !== 'object') return {};
    return Object.fromEntries(
      Object.entries(names).filter((e): e is [string, string] => typeof e[1] === 'string')
    );
  } catch {
    return {};
  }
}

/** A copy of the issue with each story's opened first names (TB-f2); the issue itself is unchanged. */
export function withNames(issue: BuildIssue, names: Record<string, string>): BuildIssue {
  if (isSpecial(issue.learners)) return issue;
  const l = issue.learners;
  return {
    ...issue,
    learners: {
      ...l,
      did: {
        ...l.did,
        items: l.did.items.map((d) => {
          const shown = d.learners.map((id) => names[id]).filter((n): n is string => !!n);
          return shown.length ? { ...d, names: shown } : d;
        })
      }
    }
  };
}
