// The build tickets' line art draws itself in (all pages revamp, owner review 2, 2026-12-29): the
// lines draw, then the picture settles, when a ticket scrolls into view, once per browser session
// for each page. The markup carries `data-draw="done"` (the finished picture, for no JavaScript);
// on a first visit this sets `wait` (lines hidden) and then `play` as each ticket comes into view.
// Pure CSS does the rest (LineArt.astro); reduce motion and lite mode show the finished picture
// whatever the attribute. No style attributes: the content security policy allows none.

/** The sessionStorage key for a page, set once its tickets have drawn in. */
export function seenKey(path: string): string {
  return `rfa-ticket-art:${path}`;
}
/** How much of the art must be in view before it draws. */
export const IN_VIEW = 0.5;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Whether this page's tickets already drew in this session. A storage that throws counts as seen. */
export function seenThisSession(store: Store | null, path: string): boolean {
  try {
    return store === null || store.getItem(seenKey(path)) !== null;
  } catch {
    return true;
  }
}

/** Notes that this page's tickets drew in. */
export function markSeen(store: Store | null, path: string): void {
  try {
    store?.setItem(seenKey(path), '1');
  } catch {
    // Private modes may refuse storage; the art then draws again next time, which is harmless.
  }
}

function sessionStore(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Sets up the draw-in for every ticket picture (`[data-draw]`) on the page. */
export function ticketDraw(
  arts: readonly Element[],
  path: string,
  store: Store | null = sessionStore(),
  observer: typeof IntersectionObserver | undefined = globalThis.IntersectionObserver
): void {
  if (arts.length === 0 || seenThisSession(store, path) || observer === undefined) return;
  markSeen(store, path);
  for (const art of arts) art.setAttribute('data-draw', 'wait');
  const watch = new observer(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.setAttribute('data-draw', 'play');
        watch.unobserve(e.target);
      }
    },
    { threshold: IN_VIEW }
  );
  for (const art of arts) watch.observe(art);
}
