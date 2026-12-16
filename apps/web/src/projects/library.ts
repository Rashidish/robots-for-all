// The public community project library (project library PL-4, PL-5, PL-b2): the list at /projects/
// and each project's page at /project/<id>/. Anyone reads published projects (migration 0147);
// the last copy of the list and of each project opened is kept on the phone for offline reading.
// Photos and programs come from the files service (/files/library/<project>/<item>).
import type { Filterable } from '../lessons/filter';

export interface PartLine {
  part: string;
  qty: number;
}

export interface PublicCard {
  id: string;
  title: string;
  description: string;
  difficulty: number;
  phase: number;
  grades: number[];
  machines: string[];
  electronics: string[];
  parts: PartLine[];
  adult_help: boolean;
  photo: string | null;
  has_program: boolean;
  credit_name: string;
  credit_org: string | null;
  published_at: string;
  /** Its place on this month's featured shelf (PL-8; migration 0151), or null. */
  featured?: number | null;
  /** On the phone only: the language of its title and description (see inLanguage). */
  wordsLang?: string;
}

export interface PublicStep {
  body: string;
  photo: string | null;
}

/** Another project as a remix credit shows it (PL-7). */
export interface Credit {
  id: string;
  title: string;
  credit_name: string;
}

export interface PublicProject extends Omit<PublicCard, 'photo' | 'has_program' | 'featured'> {
  safety_notes: string[];
  photos: string[];
  program: string | null;
  /** Its lab circuit's file (electronics lab EL-i3a, migration 0217; absent in older copies). */
  circuit?: string | null;
  version: number;
  steps: PublicStep[];
  /** What it is a remix of, while that is public (migration 0150; absent in older kept copies). */
  remix_of?: Credit | null;
  /** Its published remixes, newest first. */
  remixes?: Credit[];
  /** The newest month it was on the featured shelf ("2026-12-01"), or null. */
  featured?: string | null;
  /** Its maker's level (0 to 5) and title (0 to 4), from migration 0153. */
  maker?: { level: number; title: number };
}

/** A catalogue part's low and high price in rand (robot-parts-next §2.1). */
export type Prices = Record<string, [number, number]>;

const ID = /^[0-9a-f]{32}$/;

/** The project a page is for: /project/<id>/ (any language prefix), or ?id=<id>. */
export function projectIdFrom(pathname: string, search: string): string | null {
  const fromPath = /\/project\/([0-9a-f]{32})\/?$/.exec(pathname)?.[1];
  const id = fromPath ?? new URLSearchParams(search).get('id') ?? '';
  return ID.test(id) ? id : null;
}

/** The project a share is a remix of: My projects opened with ?remix=<id> (PL-7). */
export function remixFrom(search: string): string | null {
  const id = new URLSearchParams(search).get('remix') ?? '';
  return ID.test(id) ? id : null;
}

/** My projects, ready to share a remix of a project. */
export const remixShareHref = (id: string, lang: string) =>
  `${lang === 'en' ? '' : `/${lang}`}/projects/mine/?remix=${id}`;

/** A project's page, in the page's language. */
export const projectHref = (id: string, lang: string) =>
  `${lang === 'en' ? '' : `/${lang}`}/project/${id}/`;

/** A published project's photo or program, from the files service. */
export const fileHref = (project: string, item: string) => `/files/library/${project}/${item}`;

export const LIST_KEY = 'rfa-projects-list-v1';
export const projectKey = (id: string) => `rfa-project-v1:${id}`;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

async function load<T>(
  fetcher: typeof fetch,
  store: Store | null,
  key: string,
  rpc: string,
  body: Record<string, unknown>,
  ok: (got: unknown) => got is T
): Promise<{ data: T; offline: boolean } | null> {
  try {
    const res = await fetcher(`/db/rest/v1/rpc/${rpc}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(`${rpc} ${res.status}`);
    const got: unknown = await res.json();
    if (!ok(got)) return null;
    try {
      store?.setItem(key, JSON.stringify(got));
    } catch {
      // A full phone: still shown, just not kept.
    }
    return { data: got, offline: false };
  } catch {
    try {
      const kept = store?.getItem(key);
      const data: unknown = kept ? JSON.parse(kept) : null;
      return ok(data) ? { data, offline: true } : null;
    } catch {
      return null;
    }
  }
}

const isList = (x: unknown): x is PublicCard[] => Array.isArray(x);
const isProject = (x: unknown): x is PublicProject =>
  typeof x === 'object' && x !== null && typeof (x as { id?: unknown }).id === 'string';

/** Every published project, newest first; the kept copy when there is no signal. */
export const loadList = (fetcher: typeof fetch, store: Store | null) =>
  load(fetcher, store, LIST_KEY, 'library_public_list', {}, isList);

/** One published project (null when it isn't published, or was withdrawn or hidden). */
export const loadProject = (fetcher: typeof fetch, store: Store | null, id: string) =>
  load(fetcher, store, projectKey(id), 'library_public_project', { p_id: id }, isProject);

/** Reviewed translations of projects' titles and descriptions in one language (PL-12). */
export type Words = Record<string, { title: string; description: string }>;
export const wordsKey = (lang: string) => `rfa-project-words-v1:${lang}`;
const isWords = (x: unknown): x is Words =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

/** The translated words for a language (migration 0158); none for English, the makers' own. */
export const loadWords = async (
  fetcher: typeof fetch,
  store: Store | null,
  lang: string
): Promise<Words | null> =>
  lang === 'en'
    ? null
    : ((
        await load(
          fetcher,
          store,
          wordsKey(lang),
          'library_public_words',
          { p_lang: lang },
          isWords
        )
      )?.data ?? null);

/**
 * A project with its title and description in the reader's language when a reviewer published
 * them, and `wordsLang` saying which language its words are in (for the lang attribute).
 */
export function inLanguage<T extends { id: string; title: string; description: string }>(
  p: T,
  words: Words | null,
  lang: string
): T & { wordsLang: string } {
  const w = words?.[p.id];
  return w
    ? { ...p, title: w.title, description: w.description, wordsLang: lang }
    : { ...p, wordsLang: 'en' };
}

/** What the parts cost together, low and high, from the catalogue (unknown parts left out). */
export function cost(parts: readonly PartLine[], prices: Prices): [number, number] {
  let lo = 0;
  let hi = 0;
  for (const p of parts) {
    const price = prices[p.part];
    if (!price) continue;
    lo += price[0] * p.qty;
    hi += price[1] * p.qty;
  }
  return [Math.round(lo), Math.round(hi)];
}

/** "R10–R25", or "R15" when low and high are the same. */
export const randRange = ([lo, hi]: [number, number]) => (lo === hi ? `R${lo}` : `R${lo}–R${hi}`);

/** A project as the shared filter bar sees it (PL-5): its cheapest cost counts. */
export function filterable(p: PublicCard, prices: Prices): Filterable {
  return {
    grades: p.grades,
    mechanism: '',
    cost: cost(p.parts, prices)[0],
    machines: p.machines,
    parts: p.parts.map((x) => x.part)
  };
}

/** The editor link that opens a program file (as lessons' starter programs do: #open=, base64url).
 * The editor checks the file before loading it. */
export function editorLink(text: string, lang: string): string {
  const bytes = new TextEncoder().encode(text);
  const base64 = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
  const open = base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${lang === 'en' ? '' : `/${lang}`}/code/#open=${open}`;
}

/** The program file renamed as the remixer's own copy ("My version of …", at most 60 characters,
 * as the editor keeps); left as it is when it isn't a program file the page can read. */
export function remixProgram(text: string, name: string): string {
  try {
    const file: unknown = JSON.parse(text);
    if (typeof file !== 'object' || file === null || Array.isArray(file)) return text;
    return JSON.stringify({ ...file, name: name.slice(0, 60) });
  } catch {
    return text;
  }
}

/** "December 2026" for a featured month ("2026-12-01"), in the page's language. */
export function monthName(month: string, lang: string): string {
  const d = new Date(`${month.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(lang === 'en' ? 'en-ZA' : lang, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

/** Maker levels (PL-13) and titles (PL-15), in order: words project_level_<id>, project_title_<id>. */
export const LEVELS = ['tinkerer', 'builder', 'maker', 'engineer', 'inventor'] as const;
export const TITLES = ['spark', 'trailblazer', 'pioneer', 'visionary', 'legend'] as const;

/** A maker's card (migration 0153: my_maker_card). */
export interface MakerCard {
  published: number;
  level: number;
  next_level_at: number | null;
  points: number;
  title: number;
  next_title_at: number | null;
}

/** The word keys for a level (1 to 5; none below Tinkerer) and a title (0 Spark to 4 Legend). */
export const levelKey = (level: number) =>
  level >= 1 && level <= LEVELS.length ? `project_level_${LEVELS[level - 1] ?? ''}` : null;
export const titleKey = (title: number) =>
  `project_title_${TITLES[Math.min(Math.max(title, 0), TITLES.length - 1)] ?? 'spark'}`;

/** Top makers boards (PL-16, migration 0154), in the order they show. */
export const BOARDS = ['R-3', '4-6', '7-9', '10-12', 'adults', 'no_fee'] as const;
export type Board = (typeof BOARDS)[number];
/** The word key for each board's heading (school phases: keys have no digits). */
export const BOARD_KEYS: Record<Board, string> = {
  'R-3': 'library_board_foundation',
  '4-6': 'library_board_intermediate',
  '7-9': 'library_board_senior',
  '10-12': 'library_board_fet',
  adults: 'library_board_adults',
  no_fee: 'library_board_no_fee'
};

export interface BoardRow {
  name: string;
  org: string | null;
  points: number;
  level: number;
  title: number;
}
export type Boards = Partial<Record<Board, BoardRow[]>>;

export interface Season {
  id: string;
  from: string;
  to: string;
}
/**
 * The dates the boards are for on a day (YYYY-MM-DD): the season running then, else the season
 * that ended last, else the calendar year. Boards reset each season.
 */
export function boardWindow(
  seasons: readonly Season[],
  today: string
): { season: string | null; from: string; to: string } {
  const now = seasons.find((s) => s.from <= today && today <= s.to);
  const past = seasons.filter((s) => s.to < today).sort((a, b) => b.to.localeCompare(a.to))[0];
  const s = now ?? past;
  if (s) return { season: s.id, from: s.from, to: s.to };
  const year = today.slice(0, 4);
  return { season: null, from: `${year}-01-01`, to: `${year}-12-31` };
}

const isBoards = (x: unknown): x is Boards =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
export const BOARDS_KEY = 'rfa-makers-boards-v1';

/** The boards for some dates; the kept copy when there is no signal. */
export const loadBoards = (
  fetcher: typeof fetch,
  store: Store | null,
  window: { from: string; to: string }
) =>
  load(
    fetcher,
    store,
    `${BOARDS_KEY}:${window.from}`,
    'library_boards',
    { p_from: window.from, p_to: window.to },
    isBoards
  );
