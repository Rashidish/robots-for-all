// The shared frame's header (all pages revamp APR-1): its small gold label names the part of the
// site a page is in, and its title is the page's own <h1>, read from the page as it is built (no
// script, no extra download). The <h1> stays in the page for screen readers and print.

/** Titles already shown some other way keep their place, so the header doesn't repeat them. */
const OWN_PLACE = /\b(?:visually-hidden|slide|magazine|landing)\b/;

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&nbsp;': ' '
};

/** The text of the page's first <h1> in built HTML, or undefined when it has none of its own. */
export function pageTitleFrom(html: string): string | undefined {
  for (const m of html.matchAll(/<h1\b([^>]*)>([\s\S]*?)<\/h1>/g)) {
    const attrs = m[1] ?? '';
    if (OWN_PLACE.test(/class="([^"]*)"/.exec(attrs)?.[1] ?? '')) continue;
    const text = (m[2] ?? '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&(?:amp|lt|gt|quot|nbsp|#39|#x27);/g, (e) => ENTITIES[e] ?? e)
      .replace(/\s+/g, ' ')
      .trim();
    if (text) return text;
    return undefined;
  }
  return undefined;
}

/** The parts of the site the header's label names, by the path's first folder. */
export const SECTIONS = [
  'lessons',
  'code',
  'machines',
  'electronics',
  'cyber',
  'ai',
  'nuggets',
  'badges',
  'competitions',
  'events',
  'courses',
  'paths',
  'projects',
  'news',
  'me',
  'account',
  'about',
  'privacy',
  'security',
  'impact',
  'caps'
] as const;
export type Section = (typeof SECTIONS)[number];

/** Which part of the site a path (without its language prefix) is in, if one the label names. */
export function sectionOf(path: string): Section | undefined {
  const first = path.split('/').filter(Boolean)[0] ?? '';
  return (SECTIONS as readonly string[]).includes(first) ? (first as Section) : undefined;
}
