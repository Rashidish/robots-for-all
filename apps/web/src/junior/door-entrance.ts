// The Junior door's line-art entrance (JR-ART, docs/design/junior-door-art.md §2): Mpho's lines
// draw in, colour fills and Bona hops on, once per browser session and only when the door is at
// least 40% in view. The markup carries `.seen` (the finished picture, for no JavaScript); on a
// first visit this takes it off and adds `.play` when the door comes into view. Pure CSS does the
// rest; reduce motion shows the finished picture whatever the class.

/** The sessionStorage key set once the entrance has played. */
export const SEEN_KEY = 'rfa-jdoor-seen';
/** How much of the door must be in view before it plays. */
export const IN_VIEW = 0.4;
/** The entrance's length (about 2.5 s, the play arrow's pulse ends at 2.9 s). */
export const PLAY_MS = 2900;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Whether the entrance already played in this session. A storage that throws counts as seen. */
export function seenThisSession(store: Store | null): boolean {
  try {
    return store === null || store.getItem(SEEN_KEY) !== null;
  } catch {
    return true;
  }
}

/** Notes that the entrance played. */
export function markSeen(store: Store | null): void {
  try {
    store?.setItem(SEEN_KEY, '1');
  } catch {
    // Private modes may refuse storage; it then plays again next time, which is harmless.
  }
}

function sessionStore(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Sets up the entrance for one door link (`.junior-door`). */
export function doorEntrance(
  door: HTMLElement,
  store: Store | null = sessionStore(),
  observer: typeof IntersectionObserver | undefined = globalThis.IntersectionObserver
): void {
  if (seenThisSession(store) || observer === undefined) {
    door.classList.add('seen');
    return;
  }
  door.classList.remove('seen');
  const watch = new observer(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting && e.intersectionRatio >= IN_VIEW)) return;
      watch.disconnect();
      door.classList.add('play');
      setTimeout(() => markSeen(store), PLAY_MS);
    },
    { threshold: IN_VIEW }
  );
  watch.observe(door);
}
