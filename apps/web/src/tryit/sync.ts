// Try it stars kept with a learner's account (machines spec TI-14, TI-c2a; migration 0208). When
// a learner is signed in on this phone, each solved challenge also waits in this learner's own
// outbox until it is sent with their own session, so it works offline and never lands under
// another learner on a shared phone. Only the challenge, the stars and when: nothing else.

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const STARS_OUTBOX_KEY = 'rfa-tryit-stars-outbox';

export interface PendingStars {
  challenge: string;
  stars: number;
  solvedAt: string;
}

type Outbox = Record<string, Record<string, { stars: number; solvedAt: string }>>;

const ID = /^[a-z]+(_[a-z]+)*$/;
const goodStars = (n: unknown): n is number => n === 1 || n === 2 || n === 3;

function read(store: Store | null): Outbox {
  try {
    const raw: unknown = JSON.parse(store?.getItem(STARS_OUTBOX_KEY) ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Outbox = {};
    for (const [learner, list] of Object.entries(raw as Record<string, unknown>)) {
      if (!list || typeof list !== 'object') continue;
      for (const [id, v] of Object.entries(list as Record<string, unknown>)) {
        const p = v as { stars?: unknown; solvedAt?: unknown } | null;
        if (!ID.test(id) || !p || !goodStars(p.stars) || typeof p.solvedAt !== 'string') continue;
        (out[learner] ??= {})[id] = { stars: p.stars, solvedAt: p.solvedAt };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function write(store: Store | null, box: Outbox): void {
  try {
    store?.setItem(STARS_OUTBOX_KEY, JSON.stringify(box));
  } catch {
    // Storage blocked or full: sent now if there is a connection, else lost from the outbox.
  }
}

/** Waits a solved challenge for the learner; only the best stars wait. */
export function queueStars(
  store: Store | null,
  learnerId: string,
  challenge: string,
  stars: number,
  solvedAt: string
): void {
  if (!ID.test(challenge) || !goodStars(stars)) return;
  const box = read(store);
  const mine = (box[learnerId] ??= {});
  if ((mine[challenge]?.stars ?? 0) < stars) mine[challenge] = { stars, solvedAt };
  write(store, box);
}

/** The learner's stars still waiting to be sent. */
export function pendingStars(store: Store | null, learnerId: string): PendingStars[] {
  return Object.entries(read(store)[learnerId] ?? {}).map(([challenge, v]) => ({
    challenge,
    ...v
  }));
}

function forget(store: Store | null, learnerId: string, challenge: string, stars: number): void {
  const box = read(store);
  const mine = box[learnerId];
  // A better go waiting since the send began stays.
  if (!mine || (mine[challenge]?.stars ?? 0) > stars) return;
  const left = Object.fromEntries(Object.entries(mine).filter(([id]) => id !== challenge));
  const rest = Object.fromEntries(Object.entries(box).filter(([id]) => id !== learnerId));
  write(store, Object.keys(left).length ? { ...rest, [learnerId]: left } : rest);
}

export type StarsSent = { sent: number; left: number; signedOut: boolean };

/**
 * Sends one learner's waiting stars with their own session. Stops at the first failure; a
 * refused session (401/403) means the learner must sign in again.
 */
export async function sendStars(
  store: Store | null,
  learnerId: string,
  token: string,
  doFetch: typeof fetch
): Promise<StarsSent> {
  const waiting = pendingStars(store, learnerId);
  let sent = 0;
  for (const p of waiting) {
    let res: Response;
    try {
      res = await doFetch('/db/rest/v1/rpc/record_challenge_stars', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          p_challenge: p.challenge,
          p_stars: p.stars,
          p_solved_at: p.solvedAt
        })
      });
    } catch {
      break;
    }
    if (res.status === 401 || res.status === 403) {
      return { sent, left: waiting.length - sent, signedOut: true };
    }
    if (!res.ok) break;
    forget(store, learnerId, p.challenge, p.stars);
    sent += 1;
  }
  return { sent, left: waiting.length - sent, signedOut: false };
}

/** The learner's stars kept with their account, or null when they can't be fetched now. */
export async function fetchStars(
  token: string,
  doFetch: typeof fetch
): Promise<Record<string, number> | null> {
  try {
    const res = await doFetch('/db/rest/v1/challenge_stars?select=challenge_id,stars', {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' }
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as { challenge_id?: unknown; stars?: unknown }[];
    const out: Record<string, number> = {};
    for (const r of Array.isArray(rows) ? rows : []) {
      if (typeof r.challenge_id === 'string' && ID.test(r.challenge_id) && goodStars(r.stars))
        out[r.challenge_id] = r.stars;
    }
    return out;
  } catch {
    return null;
  }
}

/** The best of two sets of stars. */
export function bestOf(
  a: Record<string, number>,
  b: Record<string, number>
): Record<string, number> {
  const out = { ...a };
  for (const [id, n] of Object.entries(b)) if (n > (out[id] ?? 0)) out[id] = n;
  return out;
}
