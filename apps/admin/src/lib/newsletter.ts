// Newsletter issues in the back office (newsletter NL-4): each edition is typed as plain lines,
// turned into the blocks the News page shows (migration 0124), and back again for editing.
//
//   # A headline
//   A paragraph. Lines next to each other join into one paragraph; a blank line ends it.
//   - Item title | one line about it | /link        (title, text and link are each optional)
//   [Button words](/link)
//   ~ Sponsor words | https://their.site | /sponsors/their-logo.png
//                                                    (adult edition only: one sponsor block, drawn
//                                                    after the content; link and logo optional)
//
// Links go inside the site (/lessons/…); the adult edition may also link to https:// elsewhere.

export interface Item {
  title?: string;
  text?: string;
  href?: string;
}
export interface Block {
  type: 'headline' | 'text' | 'items' | 'button' | 'sponsor';
  text?: string;
  href?: string;
  items?: Item[];
  /** A sponsor's logo: a file on our own site under /sponsors/, at most 120 × 40 (TB-22). */
  logo?: string;
}
export interface Edition {
  title: string;
  blocks: Block[];
  /** NL-24: the adult edition's designed PDF, a file on our own site under /newsletter/pdf/. */
  pdf?: string;
}

export const LIMITS = { title: 120, line: 600, blocks: 30, sponsor: 120 };

/** A sponsor's logo, as the database checks it (migration 0332). */
export const sponsorLogoOk = (logo: string) =>
  /^\/sponsors\/[a-z0-9]+(-[a-z0-9]+)*\.(png|webp|svg)$/.test(logo);

/** The issue's PDF, as the database checks it (migration 0380). */
export const pdfOk = (pdf: string) => /^\/newsletter\/pdf\/[a-z0-9]+(-[a-z0-9]+)*\.pdf$/.test(pdf);

/** Adds the adult edition's PDF (NL-24), or says what is wrong with it. Empty means none. */
export function withPdf(edition: Edition, pdf: string): string[] {
  const file = pdf.trim();
  if (!file) return [];
  if (!pdfOk(file))
    return [
      'The PDF must be a file on our site under /newsletter/pdf/ (such as /newsletter/pdf/stem-brief-2027-01.pdf), added by a pull request.'
    ];
  edition.pdf = file;
  return [];
}

/** As the database checks it: inside the site, or https elsewhere for adults only. */
export function linkOk(href: string, child: boolean): boolean {
  return (
    href === '/' || /^\/[^/\\]/.test(href) || (!child && /^https:\/\/[a-z0-9.-]+(\/|$)/.test(href))
  );
}

/** Plain lines to blocks, with what is wrong (line numbers from 1). */
export function parseEdition(
  title: string,
  source: string,
  child: boolean
): { edition: Edition; problems: string[] } {
  const problems: string[] = [];
  const blocks: Block[] = [];
  const name = child ? 'Child edition' : 'Adult edition';
  const t = title.trim();
  if (!t) problems.push(`${name}: give it a title.`);
  if (t.length > LIMITS.title)
    problems.push(`${name}: the title is over ${LIMITS.title} characters.`);
  let para: string[] = [];
  const endPara = () => {
    if (para.length) blocks.push({ type: 'text', text: para.join(' ') });
    para = [];
  };
  const link = (href: string, n: number) => {
    if (!linkOk(href, child))
      problems.push(
        `${name}, line ${n}: "${href}" is not allowed${child ? ' (links stay inside the site for learners)' : ''}.`
      );
    return href;
  };
  source.split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1;
    const line = raw.trim();
    if (line.length > LIMITS.line)
      problems.push(`${name}, line ${n}: over ${LIMITS.line} characters.`);
    if (!line) return endPara();
    const button = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(line);
    if (line.startsWith('# ')) {
      endPara();
      blocks.push({ type: 'headline', text: line.slice(2).trim() });
    } else if (line.startsWith('- ')) {
      endPara();
      const [title = '', text = '', href = ''] = line
        .slice(2)
        .split('|')
        .map((s) => s.trim());
      const item: Item = {};
      if (title) item.title = title;
      if (text) item.text = text;
      if (href) item.href = link(href, n);
      const last = blocks[blocks.length - 1];
      if (last?.type === 'items' && i > 0 && source.split(/\r?\n/)[i - 1]?.trim().startsWith('- '))
        last.items?.push(item);
      else blocks.push({ type: 'items', items: [item] });
    } else if (button) {
      endPara();
      blocks.push({
        type: 'button',
        text: (button[1] ?? '').trim(),
        href: link(button[2] ?? '', n)
      });
    } else if (line.startsWith('~ ')) {
      endPara();
      if (child) problems.push(`${name}, line ${n}: no sponsor lines for learners.`);
      if (blocks.some((b) => b.type === 'sponsor'))
        problems.push(`${name}, line ${n}: one sponsor line per issue.`);
      const [text = '', href = '', logo = ''] = line
        .slice(2)
        .split('|')
        .map((s) => s.trim());
      if (text.length > LIMITS.sponsor)
        problems.push(`${name}, line ${n}: the sponsor line is over ${LIMITS.sponsor} characters.`);
      const block: Block = { type: 'sponsor', text };
      if (href) block.href = link(href, n);
      if (logo) {
        if (!sponsorLogoOk(logo))
          problems.push(
            `${name}, line ${n}: the logo must be a file on our site under /sponsors/ (png, webp or svg), added by a pull request.`
          );
        block.logo = logo;
      }
      blocks.push(block);
    } else para.push(line);
  });
  endPara();
  if (blocks.length === 0) problems.push(`${name}: write something.`);
  if (blocks.length > LIMITS.blocks) problems.push(`${name}: at most ${LIMITS.blocks} blocks.`);
  return { edition: { title: t, blocks }, problems };
}

/** Blocks back to plain lines, for editing. */
export function formatEdition(edition: Edition | undefined): string {
  if (!edition) return '';
  const out: string[] = [];
  for (const b of edition.blocks) {
    if (b.type === 'headline') out.push(`# ${b.text ?? ''}`);
    else if (b.type === 'text') out.push(b.text ?? '', '');
    else if (b.type === 'button') out.push(`[${b.text ?? ''}](${b.href ?? '/'})`);
    else if (b.type === 'sponsor') {
      const parts = [b.text ?? '', b.href ?? '', b.logo ?? ''];
      while (parts.length > 1 && !parts[parts.length - 1]) parts.pop();
      out.push(`~ ${parts.join(' | ')}`);
    } else if (b.type === 'items') {
      for (const it of b.items ?? []) {
        const parts = [it.title ?? '', it.text ?? '', it.href ?? ''];
        while (parts.length > 1 && !parts[parts.length - 1]) parts.pop();
        out.push(`- ${parts.join(' | ')}`);
      }
      out.push('');
    }
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

/** The month field: yyyy-mm. */
export function monthOk(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

// --- Wider world (NL-e1; newsletter NL-12 to NL-14, migration 0381) ---------------------------

export type WiderSection = 'opportunities' | 'news' | 'community' | 'thanks';
export const WIDER_SECTIONS: Record<WiderSection, string> = {
  opportunities: 'Opportunities',
  news: 'In the news',
  community: 'From our community',
  thanks: 'Thank you'
};
export interface WiderItem {
  id: string;
  section: WiderSection;
  headline: string;
  lines: string;
  link: string | null;
  child_safe: boolean;
  status: 'queued' | 'used' | 'dropped';
  organisation: string | null;
  /** The Build's learners' slot for a child-safe item (TB-g, migration 0410). */
  learners_slot?: LearnersSlot | null;
  learners_place?: string | null;
  learners_date?: string | null;
}

export type LearnersSlot = 'news' | 'did' | 'coming';
export const LEARNERS_SLOTS: Record<LearnersSlot, string> = {
  news: 'News in brief',
  did: 'Learners who did it',
  coming: 'Coming up'
};

/**
 * Queued items as plain editor lines, a "# Section" headline then "- headline | lines | link"
 * per item, in the sections' order. The child edition gets only items marked child-safe, and
 * keeps a link only when it stays inside our site (NL-14).
 */
export function widerLines(items: readonly WiderItem[], child: boolean): string {
  const out: string[] = [];
  for (const section of Object.keys(WIDER_SECTIONS) as WiderSection[]) {
    const mine = items.filter(
      (i) => i.status === 'queued' && i.section === section && (!child || i.child_safe)
    );
    if (mine.length === 0) continue;
    out.push(`# ${WIDER_SECTIONS[section]}`);
    for (const i of mine) {
      const one = (s: string) => s.replace(/[|\s]+/g, ' ').trim();
      const link = i.link && linkOk(i.link, child) ? i.link : '';
      out.push(`- ${[one(i.headline), one(i.lines), link].filter(Boolean).join(' | ')}`);
    }
    out.push('');
  }
  return out.join('\n').trim();
}

/** Adds lines to the end of an edition's text, with a blank line between. */
export const appendLines = (body: string, lines: string) =>
  lines ? (body.trim() ? `${body.trimEnd()}\n\n${lines}` : lines) : body;

/**
 * A first STEM Brief (NL-16): From Robots For All for the writer to fill, the impact page link
 * (counts only, published there with groups under 10 hidden), the queued Wider world and a Thank
 * you heading for the sponsor line. Nothing in it is AI wording.
 */
export function briefDraft(items: readonly WiderItem[], impact: boolean): string {
  const out = [
    '# From Robots For All',
    'Write two or three lines about this month: milestones and what is coming up.',
    ''
  ];
  if (impact)
    out.push(
      '# Impact',
      '- Our impact in numbers | Counts only, from the reviewed public snapshot. | /impact/',
      ''
    );
  out.push('# Events coming up', '[See the events](/competitions/)', '');
  const wider = widerLines(
    items.filter((i) => i.section !== 'thanks'),
    false
  );
  if (wider) out.push(wider);
  return out.join('\n').trim();
}
