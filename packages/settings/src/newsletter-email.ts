// The newsletter by email (newsletter NL-b2, NL-8): an issue's adult edition as a plain-text
// email, shared by the back office's preview and the notify service that sends it. No pictures,
// no tracking pixel and no tracked links: links inside the site are written out in full, links
// elsewhere exactly as the editor typed them. Every email ends with the one-tap unsubscribe link.

export interface EmailItem {
  title?: string;
  text?: string;
  href?: string;
}
export interface EmailBlock {
  type: 'headline' | 'text' | 'items' | 'button' | 'sponsor';
  text?: string;
  href?: string;
  items?: EmailItem[];
  /** A sponsor's logo (not in a plain-text email). */
  logo?: string;
}
export interface EmailEdition {
  title: string;
  blocks: EmailBlock[];
}

/** The words the email needs, in the subscriber's language (from content/i18n). */
export interface EmailWords {
  /** "Why you get this", with {link} for the page to manage it. */
  footer: string;
  /** "Unsubscribe with one tap: {link}". */
  unsubscribe: string;
  /** "Sponsor: {text}" (adult edition only). */
  sponsor: string;
  /** "Read it on the site: {link}", the issue in the public archive (NL-d2). */
  online?: string;
}

const fill = (s: string, v: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');

/** A link written out for an email: inside the site made absolute, https kept, others dropped. */
export function emailLink(href: string | undefined, site: string): string | null {
  if (!href) return null;
  const base = site.replace(/\/$/, '');
  if (href === '/' || /^\/[^/\\]/.test(href)) return base + href;
  if (/^https:\/\/[a-z0-9.-]+(\/|$)/.test(href)) return href;
  return null;
}

/** The unsubscribe link for one subscriber (newsletter_unsubscribe, migration 0135). */
export const unsubscribeLink = (site: string, token: string) =>
  `${site.replace(/\/$/, '')}/newsletter/#unsubscribe=${token}`;

/** The issue's month in the public archive (NL-9), in the reader's language. */
export function archiveLink(site: string, month: string, language = 'en'): string {
  return `${site.replace(/\/$/, '')}${language === 'en' ? '' : `/${language}`}/newsletter/${month}/`;
}

/**
 * One issue as { subject, text }, for one subscriber's unsubscribe link. With the issue's month
 * (and the "online" words) it opens with the link to the issue in the public archive.
 */
export function issueEmail(
  edition: EmailEdition,
  site: string,
  unsubscribe: string,
  words: EmailWords,
  archive?: { month: string; language: string }
): { subject: string; text: string } {
  const parts: string[] = [edition.title, '='.repeat(Math.min(edition.title.length, 60))];
  if (archive && words.online && /^[0-9]{4}-[0-9]{2}$/.test(archive.month))
    parts.push(fill(words.online, { link: archiveLink(site, archive.month, archive.language) }));
  // The content first, then at most one sponsor line (The Build TB-22).
  const sponsor = edition.blocks.find((b) => b.type === 'sponsor');
  const blocks = [
    ...edition.blocks.filter((b) => b.type !== 'sponsor'),
    ...(sponsor ? [sponsor] : [])
  ];
  for (const b of blocks) {
    const link = emailLink(b.href, site);
    if (b.type === 'headline' && b.text)
      parts.push(`\n${b.text}\n${'-'.repeat(Math.min(b.text.length, 60))}`);
    else if (b.type === 'text' && b.text) parts.push(b.text);
    else if (b.type === 'items')
      parts.push(
        (b.items ?? [])
          .map((it) => {
            const l = emailLink(it.href, site);
            return `- ${[it.title, it.text].filter(Boolean).join(': ')}${l ? `\n  ${l}` : ''}`;
          })
          .join('\n')
      );
    else if (b.type === 'button' && b.text) parts.push(link ? `${b.text}: ${link}` : b.text);
    else if (b.type === 'sponsor' && b.text)
      parts.push(fill(words.sponsor, { text: b.text }) + (link ? `\n${link}` : ''));
  }
  parts.push(
    '--',
    fill(words.footer, { link: `${site.replace(/\/$/, '')}/newsletter/` }),
    fill(words.unsubscribe, { link: unsubscribe })
  );
  return { subject: edition.title, text: parts.join('\n\n').replace(/\n{3,}/g, '\n\n') };
}
