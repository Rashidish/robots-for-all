// Competitions CPT-6 (spec §4.5): anonymous view counts. Opening a competition from a shared link,
// its leaderboard or its results adds one view, once per tab, sent signed out to /db/ on our own
// domain: no session, cookie or account id. The only hint is whether someone is signed in on this
// device. Offline views aren't counted (nothing is kept to send later).
import { whoHint } from '../impact/prints';

export type ViewPage = 'competition' | 'leaderboard' | 'results';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const storage = (name: 'localStorage' | 'sessionStorage'): Store | null => {
  try {
    return window[name];
  } catch {
    return null;
  }
};

// Modules MOD-g4k: view counts are a sub-switch of competitions (site switch competition_views);
// the page says when it is off, and the server checks too.
const countsOn = (): boolean =>
  typeof document === 'undefined' || document.querySelector('[data-view-counts="off"]') === null;

/** Adds one view unless this tab already counted it. Returns true when it was sent. */
export async function countView(
  id: string,
  page: ViewPage,
  post: typeof fetch = fetch,
  session: Store | null = storage('sessionStorage'),
  local: Store | null = storage('localStorage'),
  on: boolean = countsOn()
): Promise<boolean> {
  if (!on) return false;
  const key = `rfa-viewed-${page}-${id}`;
  try {
    if (session?.getItem(key)) return false;
  } catch {
    // Blocked storage: count it.
  }
  try {
    const r = await post('/db/rest/v1/rpc/count_competition_view', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({
        p_id: id,
        p_page: page,
        p_signed_in: whoHint(local, session) !== null
      })
    });
    if (!r.ok) return false;
  } catch {
    return false;
  }
  try {
    session?.setItem(key, '1');
  } catch {
    // Not kept: a reload may count again.
  }
  return true;
}
