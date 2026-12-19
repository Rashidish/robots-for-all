// Learn your way LW-a3 (LW-2, LW-3, LW-17): the way into lessons kept on the profile of whoever is
// signed in on this phone (the learner using it now, or the adult), and the default for them. Only
// the way itself is sent: 'school' or 'you'. Signed out or offline, the phone's own choice is all.
import { browserClient } from '../account/client';
import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
import type { Way } from './way';

export interface AccountWay {
  chosen: Way | null;
  /** The way they open on before choosing (LW-3); null shows both buttons. */
  default: Way | null;
}

const asWay = (v: unknown): Way | null => (v === 'school' || v === 'you' ? v : null);

/** The token of whoever is signed in on this phone, or null. */
async function token(): Promise<string | null> {
  try {
    const now = Date.now();
    const learner = currentLearner(window.sessionStorage, now);
    if (learner) {
      const s = (await liveSessions(browserStore(), now / 1000)).find(
        (x) => x.learnerId === learner
      );
      if (s) return s.token;
    }
    return (await browserClient().session())?.accessToken ?? null;
  } catch {
    return null;
  }
}

async function rpc(fn: string, body: Record<string, unknown>): Promise<unknown> {
  const t = await token();
  if (!t) return null;
  const res = await fetch(`/db/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
    body: JSON.stringify(body)
  });
  if (!res.ok) return null;
  const text = await res.text();
  return text ? (JSON.parse(text) as unknown) : null;
}

/** The profile's way and default, or null when nobody is signed in (or offline). */
export async function accountWay(): Promise<AccountWay | null> {
  try {
    const r = (await rpc('my_lesson_way', {})) as Record<string, unknown> | null;
    return r ? { chosen: asWay(r['chosen']), default: asWay(r['default']) } : null;
  } catch {
    return null;
  }
}

/** Keeps the choice on the profile too, when someone is signed in (LW-2, LW-17). */
export async function saveAccountWay(way: Way): Promise<void> {
  try {
    await rpc('set_my_lesson_way', { p_way: way });
  } catch {
    // Offline: the phone keeps the choice; the next choice online reaches the profile.
  }
}
