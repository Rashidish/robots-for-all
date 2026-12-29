// One entrance for every Mpho and Bona appearance (CHAR-ENT, docs/design/junior-door-art.md §2):
// lines draw, colour fills, one small action; once per browser session for each place, and only
// when the picture is at least 40% in view. The markup carries `.seen` (the finished picture, for
// no JavaScript); on a first visit this takes it off and adds `.play` when the picture comes into
// view. Pure CSS does the rest (styles/character-entrance.css); reduce motion shows the finished
// picture whatever the class.

/** How much of the picture must be in view before it plays. */
export const IN_VIEW = 0.4;
/** The entrance's length (about 2.5 s; the one small action ends at 2.9 s). */
export const PLAY_MS = 2900;

/** The sessionStorage key set once a place's entrance has played ('jdoor' is the Junior door). */
export function seenKey(place: string): string {
  return `rfa-${place}-seen`;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Whether the place's entrance already played in this session. A storage that throws counts as seen. */
export function seenThisSession(store: Store | null, place: string): boolean {
  try {
    return store === null || store.getItem(seenKey(place)) !== null;
  } catch {
    return true;
  }
}

/** Notes that the place's entrance played. */
export function markSeen(store: Store | null, place: string): void {
  try {
    store?.setItem(seenKey(place), '1');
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

/** Sets up the entrance for one picture (an element with `.char-ent`). */
export function characterEntrance(
  el: HTMLElement,
  place: string,
  store: Store | null = sessionStore(),
  observer: typeof IntersectionObserver | undefined = globalThis.IntersectionObserver
): void {
  if (seenThisSession(store, place) || observer === undefined) {
    el.classList.add('seen');
    return;
  }
  el.classList.remove('seen');
  const watch = new observer(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting && e.intersectionRatio >= IN_VIEW)) return;
      watch.disconnect();
      el.classList.add('play');
      setTimeout(() => markSeen(store, place), PLAY_MS);
    },
    { threshold: IN_VIEW }
  );
  watch.observe(el);
}

/** Starts every entrance on the page (`[data-char-ent]` names its place). */
export function startEntrances(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-char-ent]')) {
    characterEntrance(el, el.dataset['charEnt'] ?? 'char');
  }
}
