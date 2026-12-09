// "Parts I have" (project library PL-5): the catalogue parts someone ticked, kept on this phone so
// the lessons list and the community projects list both remember them. Nothing is sent anywhere.
import { partsFrom } from '../lessons/filter';

export const HAVE_KEY = 'rfa-parts-have-v1';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The parts kept on this phone, or null when none are ticked. */
export function loadHave(store: Store | null): string[] | null {
  try {
    return partsFrom(store?.getItem(HAVE_KEY) ?? null);
  } catch {
    return null;
  }
}

/** Keeps the ticked parts (or forgets them when none are ticked). */
export function saveHave(store: Store | null, have: readonly string[] | null): void {
  try {
    if (have && have.length) store?.setItem(HAVE_KEY, have.join(','));
    else store?.removeItem(HAVE_KEY);
  } catch {
    // Private browsing or a full phone: the filter still works for this visit.
  }
}

/** The phone's storage when the browser allows it. */
export function phoneStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
