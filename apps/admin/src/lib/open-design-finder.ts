// Open designs OD-b1 (docs/specs/open-designs.md OD-15 to OD-18; migration 0509): the finder.
// It reads the listed sources' feeds (OD-16: each with the site's terms recorded, robots rules
// kept, our own name, never a login), and checks only three things (OD-17):
//   * the licence: the design page must link one licence we may adapt (CC BY, BY-SA, BY-NC or
//     BY-NC-SA); the link is saved as evidence. No licence, NoDerivatives, CC0, all rights
//     reserved or two different licences: not saved;
//   * duplicates: already in the library, the register or this run;
//   * off-topic: not a robot, mechanism or maker project.
// It never rejects for material, controller, safety or cost: that is the adapt phase (OD-13).
// Candidates are ranked by how close they are to cardboard, our controllers and low cost, and at
// most 20 are saved a run (OD-18). Each run also rechecks every library design's source (OD-20,
// OD-b2, migration 0520): still up, same licence, or flagged for a person. Simple rules only: no
// AI calls (acceptance 6).
import {
  type Fetch,
  pageText,
  parseFeed,
  politeGet,
  robotsAllows,
  safeUrl
} from './funder-collect';

export const MAX_SAVED = 20;

/** A link as the register compares it: https, no www, no query, hash or trailing slash. */
export function normaliseUrl(url: string): string | null {
  const u = safeUrl(url);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname.replace(/\/+$/, '');
  return `https://${host}${path}`;
}

const CODES: Record<string, string> = {
  by: 'CC BY',
  'by-sa': 'CC BY-SA',
  'by-nc': 'CC BY-NC',
  'by-nc-sa': 'CC BY-NC-SA'
};
const VERSIONS = new Set(['2.0', '2.5', '3.0', '4.0']);

export type LicenceCheck =
  { licence: string; evidence: string } | { refused: 'none' | 'not_allowed' | 'unclear' };

/**
 * The licence a design page shows (OD-3, OD-17): its Creative Commons licence links. One allowed
 * licence passes with the link as evidence; anything else is refused, never guessed.
 */
export function licenceFromPage(html: string, today: string): LicenceCheck {
  const found = new Map<string, string>();
  let notAllowed = false;
  const re =
    /https?:\/\/(?:www\.)?creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)\/(\d\.\d)/gi;
  for (const m of html.matchAll(re)) {
    const kind = (m[1] ?? '').toLowerCase();
    const code = (m[2] ?? '').toLowerCase();
    const version = m[3] ?? '';
    const name = CODES[code];
    if (kind !== 'licenses' || !name || !VERSIONS.has(version)) {
      notAllowed = true;
      continue;
    }
    found.set(`${name} ${version}`, `https://creativecommons.org/licenses/${code}/${version}/`);
  }
  if (notAllowed) return { refused: found.size ? 'unclear' : 'not_allowed' };
  if (/all rights reserved/i.test(pageText(html)))
    return { refused: found.size ? 'unclear' : 'none' };
  if (found.size === 0) return { refused: 'none' };
  if (found.size > 1) return { refused: 'unclear' };
  const [[licence, link]] = [...found] as [[string, string]];
  return {
    licence,
    evidence: `The design page links the licence ${licence} (${link}); read by the finder on ${today}.`
  };
}

const words = (text: string, list: readonly string[]) => {
  const t = text.toLowerCase();
  return list.filter((w) =>
    new RegExp(`(?<![a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t)
  ).length;
};

const TOPIC = [
  'robot',
  'automaton',
  'automata',
  'mechanism',
  'crank',
  'gear',
  'linkage',
  'lever',
  'cam',
  'pulley',
  'servo',
  'motor',
  'hydraulic',
  'gripper',
  'maker',
  'stem',
  'kinetic'
] as const;
const CARDBOARD = ['cardboard', 'carton', 'paper', 'card stock', 'cereal box', 'recycled'] as const;
const BOARDS = ['micro:bit', 'microbit', 'pico', 'esp32', 'esp8266'] as const;
const CHEAP = [
  'low cost',
  'low-cost',
  'cheap',
  'inexpensive',
  'budget',
  'household',
  'free'
] as const;

/** Off-topic (OD-17): no word of a robot, mechanism or maker project. */
export const onTopic = (text: string): boolean => words(text, TOPIC) > 0;

/** How close a design is to cardboard, our controllers and low cost, 0 to 100 (OD-18). */
export function rank(text: string): number {
  const score =
    Math.min(2, words(text, CARDBOARD)) * 25 +
    Math.min(1, words(text, BOARDS)) * 25 +
    Math.min(2, words(text, CHEAP)) * 10 +
    Math.min(1, words(text, TOPIC)) * 5;
  return Math.min(100, score);
}

/** The maker a design page names (its author meta tag), else the site's name. */
export function makerFrom(html: string, url: string): string {
  const meta =
    html.match(/<meta\b[^>]*name=["']author["'][^>]*content=["']([^"']{2,120})["']/i)?.[1] ??
    html.match(/<meta\b[^>]*content=["']([^"']{2,120})["'][^>]*name=["']author["']/i)?.[1];
  const name = meta?.replace(/\s+/g, ' ').trim();
  if (name && name.length >= 2) return name;
  return `Maker on ${new URL(url).hostname.replace(/^www\./, '')}`;
}

export interface FinderSource {
  id: string;
  label: string;
  url: string;
  keywords: string[];
}
/** A library design as its source block names it (from the repository). */
export interface LibraryDesign {
  id: string;
  url: string;
  /** 'CC BY 4.0' and so on, or 'permission' for a permission-only design. */
  licence: string;
}
export interface FinderPlan {
  run: string;
  sources: FinderSource[];
  /** Normalised links of the library's designs (from the repository). */
  library: string[];
  /** The library's designs, each rechecked every run (OD-20). */
  designs?: LibraryDesign[];
  pagesPerRun: number;
}

/** A library design's source link and licence from its index.md (the source block, OD-2). */
export function designFromSource(id: string, text: string): LibraryDesign | null {
  const block = /\nsource:\n((?:[ \t]+.*\n?)+)/.exec(text)?.[1] ?? '';
  const url = /^\s+url:\s*["']?([^"'\s]+)/m.exec(block)?.[1];
  const licence = /^\s+licence:\s*["']?([^"'\n]+?)["']?\s*$/m.exec(block)?.[1]?.trim();
  if (!url || !licence || !safeUrl(url)) return null;
  return { id, url, licence };
}

export type RecheckOutcome = 'same' | 'gone' | 'licence_changed' | 'no_licence' | 'robots';

export const RECHECK_LABELS: Record<RecheckOutcome, string> = {
  same: 'up, same licence',
  gone: 'the original is gone',
  licence_changed: 'the licence changed',
  no_licence: 'no licence we may adapt now',
  robots: 'robots rules now ask us not to read it'
};

/**
 * What a design page says now against the licence its lesson names (OD-20). A permission-only
 * design is checked for being up only: its permission is in the maker's own words, not the page.
 */
export function recheckOutcome(
  licence: string,
  status: number,
  html: string,
  today: string
): { outcome: RecheckOutcome; found: string } {
  if (status >= 400 || !html)
    return { outcome: 'gone', found: `the page answered ${String(status)}` };
  if (licence === 'permission') return { outcome: 'same', found: 'the page is up' };
  const lic = licenceFromPage(html, today);
  if ('refused' in lic)
    return {
      outcome: 'no_licence',
      found:
        lic.refused === 'not_allowed'
          ? 'the page now links a licence we may not adapt'
          : lic.refused === 'unclear'
            ? 'the page now shows more than one licence, or all rights reserved'
            : 'the page no longer links a licence'
    };
  if (lic.licence !== licence)
    return { outcome: 'licence_changed', found: `the page now links ${lic.licence}` };
  return { outcome: 'same', found: lic.evidence };
}
export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;
export interface FinderResult {
  sources: number;
  items: number;
  pages: number;
  saved: number;
  noLicence: number;
  duplicates: number;
  offTopic: number;
  capReached: boolean;
  problems: { label: string; status: string }[];
  /** Library designs rechecked, and how many were flagged for a person (OD-20). */
  rechecked: number;
  flagged: number;
}

interface Item {
  title: string;
  url: string;
  text: string;
  score: number;
}

/** One finder run over the plan's sources: reads, checks, ranks and saves (OD-15 to OD-18). */
export async function runFinder(
  plan: FinderPlan,
  rpc: Rpc,
  fetcher: Fetch,
  today: string
): Promise<FinderResult> {
  const result: FinderResult = {
    sources: 0,
    items: 0,
    pages: 0,
    saved: 0,
    noLicence: 0,
    duplicates: 0,
    offTopic: 0,
    capReached: false,
    problems: [],
    rechecked: 0,
    flagged: 0
  };
  const robots = new Map<string, string>();
  const allowed = async (u: URL) => {
    if (!robots.has(u.origin)) {
      try {
        const r = await politeGet(fetcher, `${u.origin}/robots.txt`);
        robots.set(
          u.origin,
          r.status >= 500 || r.status === 401 || r.status === 403
            ? 'User-agent: *\nDisallow: /'
            : r.body
        );
      } catch {
        robots.set(u.origin, 'User-agent: *\nDisallow: /');
      }
    }
    return robotsAllows(robots.get(u.origin) ?? '', `${u.pathname}${u.search}`);
  };
  const seen = new Set(plan.library);
  const items: Item[] = [];

  for (const s of plan.sources) {
    const u = safeUrl(s.url);
    let status = 'ok';
    try {
      if (!u) status = 'not a public https address';
      else if (!(await allowed(u))) status = 'robots rules ask us not to read it';
      else {
        const page = await politeGet(fetcher, u.href);
        if (page.status >= 400 || !page.body) status = `could not read it (${page.status})`;
        else {
          const feed = parseFeed(page.body);
          if (feed.length === 0) status = 'no feed items found';
          for (const i of feed) {
            result.items++;
            const link = normaliseUrl(i.link);
            if (!link) continue;
            const text = `${i.title}\n${i.text}`;
            const keywordsMiss =
              s.keywords.length > 0 &&
              words(
                text,
                s.keywords.map((k) => k.toLowerCase())
              ) === 0;
            if (!onTopic(text) || keywordsMiss) {
              result.offTopic++;
              continue;
            }
            if (seen.has(link)) {
              result.duplicates++;
              continue;
            }
            seen.add(link);
            items.push({ title: i.title || link, url: link, text, score: rank(text) });
          }
        }
      }
    } catch {
      status = 'could not read it (no answer)';
    }
    result.sources++;
    if (status !== 'ok') result.problems.push({ label: s.label, status });
    await rpc('od_finder_source_read', { p_run: plan.run, p_source: s.id, p_status: status });
  }

  // Already in the register (any status): never read again.
  const known = new Set(
    ((await rpc('od_finder_known', { p_urls: items.map((i) => i.url) })) as string[] | null) ?? []
  );
  const queue = items
    .filter((i) => {
      if (!known.has(i.url)) return true;
      result.duplicates++;
      return false;
    })
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  for (const i of queue) {
    if (result.saved >= MAX_SAVED) break;
    if (result.pages >= plan.pagesPerRun) {
      result.capReached = true;
      break;
    }
    const u = new URL(i.url);
    try {
      if (!(await allowed(u))) {
        result.noLicence++;
        continue;
      }
      result.pages++;
      const page = await politeGet(fetcher, u.href);
      if (page.status >= 400 || !page.body) {
        result.noLicence++;
        continue;
      }
      const lic = licenceFromPage(page.body, today);
      if ('refused' in lic) {
        result.noLicence++;
        continue;
      }
      const said = (await rpc('od_finder_save', {
        p_run: plan.run,
        p_title: i.title.slice(0, 120),
        p_maker: makerFrom(page.body, i.url),
        p_url: i.url,
        p_licence: lic.licence,
        p_evidence: lic.evidence,
        p_rank: i.score
      })) as string;
      if (said === 'saved') result.saved++;
      else if (said === 'full') break;
      // 'duplicate' is counted by the database.
    } catch {
      result.noLicence++;
    }
  }

  // The recheck (OD-20): every library design, outside the page cap, flagged when anything moved.
  for (const d of plan.designs ?? []) {
    const u = safeUrl(d.url);
    let check: { outcome: RecheckOutcome; found: string };
    try {
      if (!u) check = { outcome: 'gone', found: 'not a public https address' };
      else if (!(await allowed(u)))
        check = { outcome: 'robots', found: 'robots rules now ask us not to read it' };
      else {
        const page = await politeGet(fetcher, u.href);
        check = recheckOutcome(d.licence, page.status, page.body, today);
      }
    } catch {
      check = { outcome: 'gone', found: 'no answer' };
    }
    await rpc('od_recheck_save', {
      p_run: plan.run,
      p_lesson: d.id,
      p_url: d.url,
      p_licence: d.licence,
      p_outcome: check.outcome,
      p_found: check.found
    });
    result.rechecked++;
    if (check.outcome !== 'same') result.flagged++;
  }

  await rpc('od_finder_finish', {
    p_run: plan.run,
    p_sources: result.sources,
    p_items: result.items,
    p_pages: result.pages,
    p_no_licence: result.noLicence,
    p_duplicates: result.duplicates,
    p_off_topic: result.offTopic,
    p_cap: result.capReached
  });
  return result;
}
