// The in-app newsletter (newsletter spec NL-0): published issues in the caller's edition (the
// child edition for a learner's session, the adult one otherwise), the last list kept on the phone
// for offline reading, and the new-issue dot in the bottom menu. Nothing about reading is sent.

export interface NewsItem {
  title?: string;
  text?: string;
  href?: string;
}
export interface NewsBlock {
  type: 'headline' | 'text' | 'items' | 'button' | 'sponsor';
  text?: string;
  href?: string;
  items?: NewsItem[];
  /** A sponsor's logo on our own site, /sponsors/… (The Build TB-22). */
  logo?: string;
}
export interface Issue {
  id: string;
  month: string;
  special: number;
  published_at: string;
  edition: 'adult' | 'child';
  title: string;
  blocks: NewsBlock[];
}

/** When the newest issue came out, as the database last said (written by checkNews). */
export const LATEST = 'rfa-news-latest';
/** The newest issue this phone has opened. */
export const SEEN = 'rfa-news-seen';
/** Set when the dot is switched off on this phone; the News page stays. */
export const MUTE = 'rfa-news-mute';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The dot shows when a newer issue came out than the one last opened, unless muted. */
export function showDot(store: Store): boolean {
  const latest = store.getItem(LATEST);
  return !!latest && latest > (store.getItem(SEEN) ?? '') && !store.getItem(MUTE);
}

/**
 * A link a block may carry, as the database checks it: inside the site (with the language
 * prefix), or https elsewhere for adults only. Anything else is dropped.
 */
export function safeHref(href: string | undefined, child: boolean, prefix = ''): string | null {
  if (!href) return null;
  if (href === '/' || /^\/[^/\\]/.test(href)) return prefix + href;
  if (!child && /^https:\/\/[a-z0-9.-]+(\/|$)/.test(href)) return href;
  return null;
}

/**
 * The blocks to draw. A learner never sees a sponsor; an adult sees at most one sponsor block,
 * after the content (The Build TB-22).
 */
export function visibleBlocks(issue: Issue): NewsBlock[] {
  return issue.edition === 'child'
    ? issue.blocks.filter((b) => b.type !== 'sponsor')
    : sponsorLast(issue.blocks);
}

/** The content, then the first sponsor block (if any): the sponsor never sits in the middle. */
export function sponsorLast<B extends { type: string }>(blocks: readonly B[]): B[] {
  const sponsor = blocks.find((b) => b.type === 'sponsor');
  return [...blocks.filter((b) => b.type !== 'sponsor'), ...(sponsor ? [sponsor] : [])];
}

/** A sponsor's logo: only a file on our own site under /sponsors/ (migration 0332). */
export function sponsorLogo(logo: string | undefined): string | null {
  return logo && /^\/sponsors\/[a-z0-9]+(-[a-z0-9]+)*\.(png|webp|svg)$/.test(logo) ? logo : null;
}

export interface Reader {
  /** "learner:<id>" or "adult": the edition and what is kept on the phone follow it. */
  owner: string;
  token: string;
}

const post = (fetcher: typeof fetch, fn: string, token: string, body: unknown) =>
  fetcher(`/db/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });

/** The last 12 published issues in this reader's edition and language. */
export async function fetchIssues(
  fetcher: typeof fetch,
  reader: Reader,
  lang: string
): Promise<Issue[]> {
  const res = await post(fetcher, 'news_issues', reader.token, { p_lang: lang });
  if (!res.ok) throw new Error(`news ${res.status}`);
  return (await res.json()) as Issue[];
}

/** Asks when the newest issue came out and keeps it for the dot; quiet when offline. */
export async function checkLatest(fetcher: typeof fetch, reader: Reader, store: Store) {
  try {
    const res = await post(fetcher, 'news_latest', reader.token, {});
    if (!res.ok) return;
    const at = (await res.json()) as string | null;
    if (at) store.setItem(LATEST, at);
    else store.removeItem(LATEST);
  } catch {
    // Offline: the dot keeps what it knew.
  }
}

/** Marks the newest issue as opened on this phone. */
export function markSeen(store: Store, issues: Issue[]) {
  const newest = issues[0]?.published_at;
  if (!newest) return;
  const latest = store.getItem(LATEST) ?? '';
  if (newest > latest) store.setItem(LATEST, newest);
  store.setItem(SEEN, newest > latest ? newest : latest);
}
