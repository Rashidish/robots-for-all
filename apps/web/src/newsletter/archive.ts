// Newsletter NL-d1 (spec NL-9): the public web archive at /newsletter/<yyyy-mm>/. Anyone reads a
// month's published issues (adult edition); the last copy of each month opened is kept on the
// phone for offline reading. The database counts a view per month, nothing about the reader.
import type { NewsBlock } from '../news/news';

export interface ArchiveIssue {
  special: number;
  title: string;
  blocks: NewsBlock[];
  published_at: string;
  /** NL-24: the issue's designed PDF on our own site, if it has one. */
  pdf?: string | null;
  /** NL-16: the STEM Brief (partners and funders edition), when the issue has one. */
  brief?: {
    title: string;
    blocks: NewsBlock[];
    pdf?: string | null;
    /** NL-47, NL-48: the cover's two fixed lines, set by an owner (never by the issue). */
    cover?: BriefCover | null;
  } | null;
  /** Set by flipEdition when the flipbook shows the STEM Brief. */
  cover?: BriefCover | null;
}
/** The STEM Brief cover's supporting line (NL-47) and cover line (NL-48). */
export interface BriefCover {
  supporting: string;
  line: string;
}
export interface Archive {
  month: string;
  issues: ArchiveIssue[];
  months: string[];
}

const MONTH = /^[0-9]{4}-(0[1-9]|1[0-2])$/;

/** The month a page is for: /newsletter/2026-12/ or its /flipbook/ (any language), or ?m=. */
export function monthFrom(pathname: string, search: string): string | null {
  const fromPath = /\/newsletter\/([0-9]{4}-[0-9]{2})(\/flipbook)?\/?$/.exec(pathname)?.[1];
  const month = fromPath ?? new URLSearchParams(search).get('m') ?? '';
  return MONTH.test(month) ? month : null;
}

/** The archive link for a month, in the page's language. */
export const archiveHref = (month: string, lang: string) =>
  `${lang === 'en' ? '' : `/${lang}`}/newsletter/${month}/`;

export const cacheKey = (month: string, lang: string) => `rfa-newsletter-archive:${lang}:${month}`;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The month from the database, kept on the phone; the kept copy when there is no signal. */
export async function loadArchive(
  fetcher: typeof fetch,
  store: Store | null,
  month: string,
  lang: string
): Promise<{ archive: Archive; offline: boolean } | null> {
  try {
    const res = await fetcher('/db/rest/v1/rpc/newsletter_archive', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_month: month, p_lang: lang })
    });
    if (!res.ok) throw new Error(`archive ${res.status}`);
    const archive = (await res.json()) as Archive;
    try {
      store?.setItem(cacheKey(month, lang), JSON.stringify(archive));
    } catch {
      // A full phone: still shown, just not kept.
    }
    return { archive, offline: false };
  } catch {
    try {
      const kept = store?.getItem(cacheKey(month, lang));
      return kept ? { archive: JSON.parse(kept) as Archive, offline: true } : null;
    } catch {
      return null;
    }
  }
}
