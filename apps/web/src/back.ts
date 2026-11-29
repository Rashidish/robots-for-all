// "Back to where I came from" (owner, 2026-11-29): a page opened from another page — a lesson from
// a topic's lesson list, a topic from a lesson's card, a template from a lesson — offers a way back
// to that page, not only to its usual parent. The site sends no referrer (privacy), so when a
// link on our site is followed this tab notes where it came from and where it goes
// (sessionStorage: a path and a heading, nothing personal), and the next page checks the note.
// Pages without a back link get one; with no note (a bookmark, a typed address, a new tab) the
// usual back link stays.

export interface Visit {
  path: string;
  title: string;
}

/** How this page was reached (PerformanceNavigationTiming.type). */
export type NavType = 'navigate' | 'reload' | 'back_forward' | 'prerender';

const LINK = 'rfa-link';
const FROM = 'rfa-from';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function read<T>(s: Store, key: string): T | null {
  try {
    return JSON.parse(s.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

const isVisit = (v: unknown): v is Visit =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as Visit).path === 'string' &&
  typeof (v as Visit).title === 'string';

/** Notes that a link on `from` was followed to `to` (a path on our site). */
export function noteLink(s: Store, from: Visit, to: string): void {
  try {
    s.setItem(LINK, JSON.stringify({ from, to }));
  } catch {
    // Storage blocked: the usual back link stays.
  }
}

/** The page this one was opened from, if a link on our site led here; a reload keeps it. */
export function cameFrom(s: Store, current: Visit, how: NavType): Visit | null {
  const link = read<{ from: unknown; to: unknown }>(s, LINK);
  let from: Visit | null = null;
  if (how === 'reload') {
    const kept = read<unknown>(s, FROM);
    from = isVisit(kept) && kept.path === current.path ? null : isVisit(kept) ? kept : null;
  } else if (how === 'navigate' && link && link.to === current.path && isVisit(link.from)) {
    from = link.from.path === current.path ? null : link.from;
  }
  try {
    s.removeItem(LINK);
    s.setItem(FROM, JSON.stringify(from));
  } catch {
    // Storage blocked.
  }
  return from;
}

/**
 * Shows "← Back to <page>" at the top of any page opened from another page on our site (owner,
 * 2026-11-29: on every page, not only where the usual link went elsewhere). The page's own back
 * link becomes it; a page without one gets one. Following it goes back in the browser's history,
 * so the earlier page opens where the reader left it (offline too).
 */
export function setupBack(doc: Document, from: Visit | null, label: string, hasHistory: boolean) {
  if (!from) return;
  let link = doc.querySelector<HTMLAnchorElement>('.back a');
  if (!link) {
    const main = doc.getElementById('main');
    if (!main) return;
    const p = doc.createElement('p');
    p.className = 'back back-added';
    link = doc.createElement('a');
    p.append(link);
    main.prepend(p);
  }
  link.textContent = `← ${label.replace('{page}', from.title)}`;
  link.href = from.path;
  link.removeAttribute('lang');
  link.addEventListener('click', (event) => {
    if (!hasHistory) return;
    event.preventDefault();
    history.back();
  });
}

/**
 * The same back button again at the bottom of the page (owner, 2026-11-29), so a reader who
 * scrolled to the end doesn't have to scroll up. It does exactly what the top one does.
 */
export function addBottomBack(doc: Document): void {
  const top = doc.querySelector<HTMLAnchorElement>('.back a');
  const main = doc.getElementById('main');
  if (!top || !main || main.querySelector('.back-bottom')) return;
  const p = doc.createElement('p');
  p.className = 'back back-added back-bottom';
  const a = doc.createElement('a');
  a.href = top.href;
  a.textContent = top.textContent;
  const lang = top.getAttribute('lang');
  if (lang) a.setAttribute('lang', lang);
  a.addEventListener('click', (event) => {
    event.preventDefault();
    top.click();
  });
  p.append(a);
  main.append(p);
}
