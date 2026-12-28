// Nugget stars kept with a learner's account (nuggets NG-e2a; NG-31, NG-35; migration 0533), so
// they can reach the class board. When a learner is signed in on this phone, each Nugget's best
// stars (and the smallest program that worked) wait in this learner's own outbox until they are
// sent with their own session: it works offline and never lands under another learner on a
// shared phone. Only the Nugget, the stars, the size and when: nothing else.
//
// The server keeps them only with the parent's "record" consent and with Nuggets on for the
// learner (record_nugget_stars); a refusal for either is final for that go, so it leaves the
// outbox instead of waiting forever. A refused session still means "sign in again".

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const NUGGET_OUTBOX_KEY = 'rfa-nugget-stars-outbox';

export interface PendingNuggetStars {
  nugget: string;
  stars: number;
  /** The fewest blocks, lines or wires of a program that worked, if known. */
  size: number | null;
  solvedAt: string;
}

type Waiting = Omit<PendingNuggetStars, 'nugget'>;
type Outbox = Record<string, Record<string, Waiting>>;

const ID = /^[a-z]+(-[a-z]+)*$/;
const goodStars = (n: unknown): n is number => n === 1 || n === 2 || n === 3;
const goodSize = (n: unknown): n is number | null =>
  n === null || (typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 999);

function read(store: Store | null): Outbox {
  try {
    const raw: unknown = JSON.parse(store?.getItem(NUGGET_OUTBOX_KEY) ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Outbox = {};
    for (const [learner, list] of Object.entries(raw as Record<string, unknown>)) {
      if (!list || typeof list !== 'object') continue;
      for (const [id, v] of Object.entries(list as Record<string, unknown>)) {
        const p = v as Partial<Waiting> | null;
        if (!ID.test(id) || id.length > 60 || !p) continue;
        if (!goodStars(p.stars) || !goodSize(p.size ?? null) || typeof p.solvedAt !== 'string')
          continue;
        (out[learner] ??= {})[id] = { stars: p.stars, size: p.size ?? null, solvedAt: p.solvedAt };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function write(store: Store | null, box: Outbox): void {
  try {
    store?.setItem(NUGGET_OUTBOX_KEY, JSON.stringify(box));
  } catch {
    // Storage blocked or full: sent now if there is a connection, else lost from the outbox.
  }
}

const smaller = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.min(a, b);

/** Waits a Nugget's stars for the learner: the best stars and the smallest size wait. */
export function queueNuggetStars(
  store: Store | null,
  learnerId: string,
  nugget: string,
  stars: number,
  size: number | null,
  solvedAt: string
): void {
  if (!ID.test(nugget) || nugget.length > 60 || !goodStars(stars)) return;
  const kept = goodSize(size) ? size : null;
  const box = read(store);
  const mine = (box[learnerId] ??= {});
  const was = mine[nugget];
  if (was && was.stars >= stars && smaller(was.size, kept) === was.size) return;
  mine[nugget] = {
    stars: Math.max(was?.stars ?? 0, stars),
    size: smaller(was?.size ?? null, kept),
    solvedAt: was && was.stars >= stars ? was.solvedAt : solvedAt
  };
  write(store, box);
}

/** The learner's Nugget stars still waiting to be sent. */
export function pendingNuggetStars(store: Store | null, learnerId: string): PendingNuggetStars[] {
  return Object.entries(read(store)[learnerId] ?? {}).map(([nugget, v]) => ({ nugget, ...v }));
}

function forget(store: Store | null, learnerId: string, sent: PendingNuggetStars): void {
  const box = read(store);
  const mine = box[learnerId];
  const now = mine?.[sent.nugget];
  if (!mine || !now) return;
  // A better go waiting since the send began stays.
  if (now.stars > sent.stars || smaller(now.size, sent.size) !== sent.size) return;
  const left = Object.fromEntries(Object.entries(mine).filter(([id]) => id !== sent.nugget));
  const rest = Object.fromEntries(Object.entries(box).filter(([id]) => id !== learnerId));
  write(store, Object.keys(left).length ? { ...rest, [learnerId]: left } : rest);
}

/** A refusal the server gives for this learner (no consent, Nuggets off, a bad value). */
async function refusedForGood(res: Response): Promise<boolean> {
  if (res.status === 400) return true;
  if (res.status !== 403) return false;
  try {
    const body = (await res.json()) as { message?: unknown };
    const said = typeof body.message === 'string' ? body.message : '';
    return /consent|switched off/.test(said);
  } catch {
    return false;
  }
}

export type NuggetStarsSent = { sent: number; left: number; signedOut: boolean };

/**
 * Sends one learner's waiting Nugget stars with their own session. Stops at the first failure
 * that may pass (offline, a server error); a refused session means the learner signs in again.
 */
export async function sendNuggetStars(
  store: Store | null,
  learnerId: string,
  token: string,
  doFetch: typeof fetch
): Promise<NuggetStarsSent> {
  const waiting = pendingNuggetStars(store, learnerId);
  let sent = 0;
  let dropped = 0;
  for (const p of waiting) {
    let res: Response;
    try {
      res = await doFetch('/db/rest/v1/rpc/record_nugget_stars', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          p_nugget: p.nugget,
          p_stars: p.stars,
          p_size: p.size,
          p_solved_at: p.solvedAt
        })
      });
    } catch {
      break;
    }
    if (res.ok) {
      forget(store, learnerId, p);
      sent += 1;
      continue;
    }
    if (await refusedForGood(res)) {
      forget(store, learnerId, p);
      dropped += 1;
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      return { sent, left: waiting.length - sent - dropped, signedOut: true };
    }
    break;
  }
  return { sent, left: pendingNuggetStars(store, learnerId).length, signedOut: false };
}
