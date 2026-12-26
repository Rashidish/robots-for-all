// Newsletter NL-f (spec NL-20 to NL-26): the STEM Brief flipbook. A published adult issue from the
// public archive, laid out as pages: a cover (a STEM Brief's with its two fixed lines, NL-47 and
// NL-48; otherwise with the contents), one page per section (each
// headline starts one; a long section carries on over more pages), and a last page with three
// doors. Opens and PDF downloads are counted anonymously; nothing about the reader or the pages
// read is sent.
import { type NewsBlock, sponsorLast } from '../news/news';
import type { ArchiveIssue, BriefCover } from './archive';

export type FlipPage =
  | {
      kind: 'cover';
      title: string;
      contents: { title: string; page: number }[];
      /** The STEM Brief's cover (NL-47, NL-48): its two fixed lines and no teasers. */
      brief: BriefCover | null;
    }
  | { kind: 'section'; heading: string | null; blocks: NewsBlock[]; more: boolean }
  | { kind: 'doors' };

/** Blocks on one page at most, so a page fits a 360 px phone without much scrolling. */
export const PER_PAGE = 4;

/** The cover lines when an issue kept on the phone came before them (NL-47, NL-48). */
export interface CoverFallback {
  supporting: string;
  line: string;
}

/**
 * What the flipbook shows: the STEM Brief when the issue has one (NL-16), else the adult edition.
 * A STEM Brief always gets its two cover lines: the owner's from the archive, else the fallback.
 */
export function flipEdition(issue: ArchiveIssue, fallback: CoverFallback): ArchiveIssue {
  const b = issue.brief;
  if (!b?.title) return { ...issue, cover: null };
  const pick = (given: string | undefined, kept: string) => {
    const words = typeof given === 'string' ? given.trim() : '';
    return words === '' ? kept : words;
  };
  const cover: BriefCover = {
    supporting: pick(b.cover?.supporting, fallback.supporting),
    line: pick(b.cover?.line, fallback.line)
  };
  return { ...issue, title: b.title, blocks: b.blocks, pdf: b.pdf ?? issue.pdf ?? null, cover };
}

/**
 * The issue as pages: cover, sections, doors. A STEM Brief's cover carries only its fixed lines
 * (NL-48: no teasers, so no contents); the whole cover opens the first page.
 */
export function flipPages(issue: ArchiveIssue): FlipPage[] {
  const sections: { heading: string | null; blocks: NewsBlock[] }[] = [];
  for (const block of sponsorLast(issue.blocks)) {
    if (block.type === 'headline') sections.push({ heading: block.text ?? '', blocks: [] });
    else {
      const last = sections[sections.length - 1];
      if (last) last.blocks.push(block);
      else sections.push({ heading: null, blocks: [block] });
    }
  }
  const body: FlipPage[] = [];
  const contents: { title: string; page: number }[] = [];
  for (const s of sections) {
    if (s.heading) contents.push({ title: s.heading, page: body.length + 2 });
    const chunks: NewsBlock[][] = [];
    for (let i = 0; i < Math.max(1, s.blocks.length); i += PER_PAGE)
      chunks.push(s.blocks.slice(i, i + PER_PAGE));
    chunks.forEach((blocks, i) =>
      body.push({ kind: 'section', heading: s.heading, blocks, more: i > 0 })
    );
  }
  const brief = issue.cover ?? null;
  return [
    { kind: 'cover', title: issue.title, contents: brief ? [] : contents, brief },
    ...body,
    { kind: 'doors' }
  ];
}

/** The flipbook's address for an issue: /newsletter/<month>/flipbook/ (?issue= for a special). */
export const flipbookHref = (month: string, special: number, lang: string) =>
  `${lang === 'en' ? '' : `/${lang}`}/newsletter/${month}/flipbook/${special ? `?issue=${String(special)}` : ''}`;

/** Whether the archive page was opened as a flipbook. */
export const isFlipbook = (pathname: string, search: string) =>
  /\/newsletter\/[0-9]{4}-[0-9]{2}\/flipbook\/?$/.test(pathname) ||
  new URLSearchParams(search).get('view') === 'flipbook';

/** The issue a flipbook address asks for (0, the monthly issue, unless ?issue=1…6). */
export function issueFrom(search: string): number {
  const n = Number(new URLSearchParams(search).get('issue') ?? 0);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : 0;
}

/** The issue's PDF, only when it is a file on our own site (NL-24). */
export const pdfHref = (pdf: string | null | undefined) =>
  pdf && /^\/newsletter\/pdf\/[a-z0-9]+(-[a-z0-9]+)*\.pdf$/.test(pdf) ? pdf : null;

/** One anonymous open or download (NL-25). Never throws; offline it simply isn't counted. */
export async function countFlip(
  fetcher: typeof fetch,
  month: string,
  special: number,
  what: 'open' | 'download'
): Promise<void> {
  try {
    await fetcher('/db/rest/v1/rpc/newsletter_flipbook_count', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_month: month, p_special: special, p_what: what }),
      keepalive: true
    });
  } catch {
    // No signal: not counted.
  }
}
