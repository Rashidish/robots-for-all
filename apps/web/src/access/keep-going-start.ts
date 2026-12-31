// On the Register free to keep going page the server answers past the tries (ADR-0032, AP-a3b2):
// when someone is registered on this phone after all (the cookie ran out, or was never given on
// this phone since they signed in), one signed-in call through /db/ gives the cookie back, and the
// page they asked for opens again. Tried once per page in a tab, so it never loops.
import { adultKept } from './tiers';

export const RENEW_FLAG = 'rfa-reg-renew:';

export interface RenewDeps {
  /** A signed-in person's token on this phone: an adult's (refreshed) or a live learner's. */
  token: () => Promise<string | null>;
  post: typeof fetch;
  tab: Pick<Storage, 'getItem' | 'setItem'> | null;
  path: string;
  reload: () => void;
}

/** True when the cookie came back and the page is reloading. */
export async function renewAndReload(deps: RenewDeps): Promise<boolean> {
  const flag = RENEW_FLAG + deps.path;
  try {
    if (deps.tab?.getItem(flag)) return false;
    deps.tab?.setItem(flag, '1');
  } catch {
    return false;
  }
  const token = await deps.token().catch(() => null);
  if (!token) return false;
  try {
    const res = await deps.post('/db/rest/v1/rpc/my_modules', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: '{}'
    });
    if (!res.ok) return false;
  } catch {
    return false;
  }
  deps.reload();
  return true;
}

/** The token of whoever is signed in here, adults first; null when nobody is. */
export async function tokenHere(): Promise<string | null> {
  let kept: string | null;
  try {
    kept = adultKept(localStorage);
  } catch {
    kept = null;
  }
  if (kept) {
    const { browserClient } = await import('../account/client');
    const s = await browserClient()
      .session()
      .catch(() => null);
    if (s) return s.accessToken;
  }
  // browserStore only, so the learner sessions chunk on every page stays the same size (APR-10).
  const { browserStore } = await import('../learner/sessions');
  const now = Date.now() / 1000;
  return (await browserStore().all()).find((s) => s.expiresAt > now + 60)?.token ?? null;
}
