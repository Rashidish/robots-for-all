// Voice VO-11 (docs/specs/voice.md): is the voice module off for the person using this phone? An
// organisation may hide Read to me for its members (modules MOD-14 to MOD-17). The list of modules
// off for them is the one the phone keeps (account/modules.ts); an adult's is refreshed in the
// background when they are online with a live sign-in. A person with no list, or signed out, hears
// the voice: it is core learning, and the server holds nothing behind it.
import { myModules, type ModuleOff } from '../account/modules';

interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const offIn = (list: ModuleOff[] | null) => Boolean(list?.some((r) => r.module === 'voice'));

/** The list this phone keeps for a person (a learner's id or an adult's user id). */
export function keptModules(store: Pick<Store, 'getItem'>, who: string | null): ModuleOff[] | null {
  if (!who) return null;
  try {
    const kept: unknown = JSON.parse(store.getItem(`rfa-modules:${who}`) ?? 'null');
    return Array.isArray(kept) ? (kept as ModuleOff[]) : null;
  } catch {
    return null;
  }
}

/** The learner using the phone now (this tab), from the sign-in kept in the tab. */
function learnerNow(tab: Pick<Store, 'getItem'>): string | null {
  try {
    const v = JSON.parse(tab.getItem('rfa-learner-now') ?? 'null') as { id?: unknown } | null;
    return typeof v?.id === 'string' && v.id ? v.id : null;
  } catch {
    return null;
  }
}

/** The adult's kept sign-in: who and a token (possibly expired), never refreshed here. */
function adultNow(store: Pick<Store, 'getItem'>): { id: string; token: string } | null {
  try {
    const s = JSON.parse(store.getItem('rfa-session') ?? 'null') as {
      userId?: unknown;
      accessToken?: unknown;
    } | null;
    return typeof s?.userId === 'string' && typeof s.accessToken === 'string'
      ? { id: s.userId, token: s.accessToken }
      : null;
  } catch {
    return null;
  }
}

/**
 * Tells `onOff` whether voice is off for the person: at once from the kept list, then again for
 * an adult once a fresh list comes back. A learner's list is refreshed by their own pages.
 */
export function voiceOffForMe(
  store: Store,
  tab: Pick<Store, 'getItem'>,
  doFetch: typeof fetch,
  onOff: (off: boolean) => void
): void {
  const learner = learnerNow(tab);
  if (learner) {
    onOff(offIn(keptModules(store, learner)));
    return;
  }
  const adult = adultNow(store);
  if (!adult) {
    onOff(false);
    return;
  }
  onOff(offIn(keptModules(store, adult.id)));
  void myModules(doFetch, adult.token, store)
    .then((list) => {
      // No fresh list (offline, or the sign-in can't be read): the kept answer stands.
      if (list) onOff(offIn(list));
    })
    .catch(() => undefined);
}
