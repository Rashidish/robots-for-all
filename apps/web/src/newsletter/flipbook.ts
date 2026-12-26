// Newsletter NL-f (spec NL-20 to NL-26): the STEM Brief flipbook. A published adult issue from the
// public archive, laid out as pages: the cover, the contents, one page per section (each headline
// starts one; a long section carries on over more pages), and a last page with three doors.
// NL-47, NL-48: the cover holds only the masthead, the month, the cover line and the supporting
// line, both from the template (never from an issue, so no draft can remove them); no teasers,
// and the whole cover opens the next page. Opens and PDF downloads are counted anonymously;
// nothing about the reader or the pages read is sent.
import { type NewsBlock, sponsorLast } from '../news/news';
import type { ArchiveIssue, Cover } from './archive';

export type FlipPage =
  | { kind: 'cover'; line: string; supporting: string }
  | { kind: 'contents'; title: string; contents: { title: string; page: number }[] }
  | { kind: 'section'; heading: string | null; blocks: NewsBlock[]; more: boolean }
  | { kind: 'doors' };

/** Blocks on one page at most, so a page fits a 360 px phone without much scrolling. */
export const PER_PAGE = 4;

/** What the flipbook shows: the STEM Brief when the issue has one (NL-16), else the adult edition. */
export function flipEdition(issue: ArchiveIssue): ArchiveIssue {
  const b = issue.brief;
  return b?.title
    ? { ...issue, title: b.title, blocks: b.blocks, pdf: b.pdf ?? issue.pdf ?? null }
    : issue;
}

/** The template's cover lines when the archive didn't bring them (an older copy on the phone). */
export interface CoverDefaults {
  line: string;
  supporting: string;
}

/** The cover's two lines: the owner's, else the template's own words. Always both. */
export function coverLines(cover: Cover | null | undefined, defaults: CoverDefaults) {
  const pick = (v: string | null | undefined, d: string) => (v?.trim() ? v.trim() : d);
  return {
    line: pick(cover?.line, defaults.line),
    supporting: pick(cover?.supporting, defaults.supporting)
  };
}

/** The issue as pages: cover, contents, sections, doors. */
export function flipPages(
  issue: ArchiveIssue,
  cover: Cover | null | undefined,
  defaults: CoverDefaults
): FlipPage[] {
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
    if (s.heading) contents.push({ title: s.heading, page: body.length + 3 });
    const chunks: NewsBlock[][] = [];
    for (let i = 0; i < Math.max(1, s.blocks.length); i += PER_PAGE)
      chunks.push(s.blocks.slice(i, i + PER_PAGE));
    chunks.forEach((blocks, i) =>
      body.push({ kind: 'section', heading: s.heading, blocks, more: i > 0 })
    );
  }
  return [
    { kind: 'cover', ...coverLines(cover, defaults) },
    { kind: 'contents', title: issue.title, contents },
    ...body,
    { kind: 'doors' }
  ];
}

/** The flipbook's address for an issue: /newsletter/<month>/flipbook/ (?issue= for a special). */
export const flipbookHref = (month: string, special: number, lang: string) =>
  `${lang === 'en' ? '' : `/${lang}`}/newsletter/${month}/flipbook/${special ? `?issue=${String(special)}` : ''}`;

/**
 * The STEM Brief's open address (NL-49): /stem-brief/<month>/ (?issue= for a special), the one
 * link shared on LinkedIn and in invitations; it opens the flipbook without sign-in.
 */
export const stemBriefHref = (month: string, special: number, lang: string) =>
  `${lang === 'en' ? '' : `/${lang}`}/stem-brief/${month}/${special ? `?issue=${String(special)}` : ''}`;

/** Whether the archive page was opened as a flipbook (its address or the STEM Brief's). */
export const isFlipbook = (pathname: string, search: string) =>
  /\/newsletter\/[0-9]{4}-[0-9]{2}\/flipbook\/?$/.test(pathname) ||
  /\/stem-brief\/[0-9]{4}-[0-9]{2}\/?$/.test(pathname) ||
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
