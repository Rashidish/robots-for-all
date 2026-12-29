// The staff Hello page's behaviour (staff kit SK-1, spec §2), from the reference's script:
// tapping the logo replays the animation; Save my contact (a link to /<slug>.vcf, so it works
// before this loads) shows "Saved to your phone" and a short message. Also: the page and its
// vCard are kept for offline the first time (the service worker keeps them on later visits), and
// one anonymous count of the visit (totals only: signed out, no cookie, no IP; the /db/ proxy
// sends none).

export const PAGES_CACHE = 'rfa-pages';
/** The lite-mode test the page loads before it paints (public/brand/staff/lite.js). */
export const LITE = '/brand/staff/lite.js';

interface Win {
  navigator: Navigator;
  caches?: CacheStorage;
  fetch: typeof fetch;
  addEventListener: Window['addEventListener'];
  setTimeout: Window['setTimeout'];
  clearTimeout: Window['clearTimeout'];
}

/**
 * Restarts every animation on the page. The reference restarts doc.getAnimations(), but once the
 * page has finished, the animations that only fill backwards are no longer listed, so most of the
 * logo would not replay: the page's animations are switched off for one frame and on again.
 */
export function replay(doc: Document): void {
  const root = doc.documentElement;
  root.classList.add('sk-replay');
  void root.offsetWidth; // apply "no animation" before switching back
  root.classList.remove('sk-replay');
}

export function setupHello(doc: Document, win: Win): void {
  const $ = (id: string) => doc.getElementById(id);
  const toastEl = $('toast');
  let timer: number | undefined;
  const toast = (t: string) => {
    if (!toastEl) return;
    toastEl.textContent = t;
    toastEl.hidden = false;
    win.clearTimeout(timer);
    timer = win.setTimeout(() => (toastEl.hidden = true), 2200);
  };
  const save = $('save');
  const saved = $('saved');
  save?.addEventListener('click', () => {
    // The link downloads the vCard; the page then shows it was saved, as in the reference.
    save.hidden = true;
    if (saved) saved.hidden = false;
    toast(doc.body.dataset['saved'] ?? '');
  });
  $('replay')?.addEventListener('click', () => replay(doc));
  // Back to the page from the browser's history: play it again, like a visit.
  win.addEventListener('pageshow', (e) => {
    if ((e as PageTransitionEvent).persisted) replay(doc);
  });

  const slug = doc.body.dataset['slug'] ?? '';
  if (!slug) return;
  if (import.meta.env.PROD) void keepOffline(win, slug, save !== null);
  void countVisit(win, slug);
}

/** The page and its vCard into the pages cache, so the page opens offline after one visit. */
export async function keepOffline(win: Win, slug: string, card: boolean): Promise<void> {
  const sw = win.navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!sw || !win.caches || !win.navigator.onLine) return;
  try {
    if (!sw.controller) await sw.register('/sw.js');
    await sw.ready;
    const cache = await win.caches.open(PAGES_CACHE);
    const has = await cache.match(`/${slug}/`);
    const urls = [...(has ? [] : [`/${slug}/`, LITE]), ...(card ? [`/${slug}.vcf`] : [])];
    if (urls.length > 0) await cache.addAll(urls);
  } catch {
    // No room or no worker: the page just isn't kept this time.
  }
}

/** One visit counted, signed out (migration 0570, count_staff_page_view). */
export async function countVisit(win: Win, slug: string): Promise<boolean> {
  if (!win.navigator.onLine) return false;
  try {
    const r = await win.fetch('/db/rest/v1/rpc/count_staff_page_view', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({ p_slug: slug })
    });
    return r.ok;
  } catch {
    return false;
  }
}
