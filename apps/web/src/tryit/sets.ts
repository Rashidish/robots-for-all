// Try it challenges set for a class (machines spec TI-14, TI-c2c1; migration 0210). The teacher's
// panel sends the picked challenges, each with one target for the whole class or none; a signed-in
// learner's Try it fetches the sets for their classes and keeps the last ones on the phone, per
// learner, so they still show offline.

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export interface SetTopic {
  topic: string;
  title: string;
  challenges: { id: string; targets: number[]; percent: boolean }[];
}

export interface SetChoice {
  challenge: string;
  target: number | null;
}

/** Each challenge's target for the class, or null for each learner's own. */
export type Sets = Record<string, number | null>;

const ID = /^[a-z]+(_[a-z]+)*$/;
export const SETS_KEY = 'rfa-tryit-sets';

/** What the panel saves: the picked challenges, a target only when it is one of the challenge's. */
export function setChoices(
  topics: readonly SetTopic[],
  picked: Record<string, boolean>,
  target: Record<string, string>
): SetChoice[] {
  return topics.flatMap((topic) =>
    topic.challenges
      .filter((c) => picked[c.id])
      .map((c) => {
        const raw = target[c.id];
        const n = raw === undefined || raw === '' ? NaN : Number(raw);
        return { challenge: c.id, target: c.targets.includes(n) ? n : null };
      })
  );
}

/** The rows from my_challenge_sets, checked. */
export function readSets(rows: unknown): Sets {
  const out: Sets = {};
  for (const r of Array.isArray(rows) ? rows : []) {
    const row = r as { challenge_id?: unknown; target?: unknown } | null;
    if (typeof row?.challenge_id !== 'string' || !ID.test(row.challenge_id)) continue;
    const n = row.target === null ? null : Number(row.target);
    out[row.challenge_id] = n === null || Number.isFinite(n) ? n : null;
  }
  return out;
}

/** The learner's last sets on this phone. */
export function keptSets(store: Store | null, learnerId: string): Sets {
  try {
    const all = JSON.parse(store?.getItem(SETS_KEY) ?? '{}') as Record<string, unknown>;
    return readSets(
      Object.entries((all[learnerId] as Record<string, unknown> | undefined) ?? {}).map(
        ([challenge_id, target]) => ({ challenge_id, target })
      )
    );
  } catch {
    return {};
  }
}

function keep(store: Store | null, learnerId: string, sets: Sets): void {
  try {
    const all = JSON.parse(store?.getItem(SETS_KEY) ?? '{}') as Record<string, unknown>;
    store?.setItem(SETS_KEY, JSON.stringify({ ...all, [learnerId]: sets }));
  } catch {
    // Storage blocked: the sets show while the page is open.
  }
}

/** Fetches the sets for the learner's classes and keeps them; the kept ones when offline. */
export async function fetchSets(
  store: Store | null,
  learnerId: string,
  token: string,
  doFetch: typeof fetch
): Promise<Sets> {
  try {
    const res = await doFetch('/db/rest/v1/rpc/my_challenge_sets', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: '{}'
    });
    if (!res.ok) return keptSets(store, learnerId);
    const sets = readSets(await res.json());
    keep(store, learnerId, sets);
    return sets;
  } catch {
    return keptSets(store, learnerId);
  }
}

/** A set challenge's target for this go: the class's own if it is one of the challenge's. */
export function setTarget(
  sets: Sets,
  c: { id: string; targets: readonly number[] }
): number | null {
  const n = sets[c.id];
  return n !== undefined && n !== null && c.targets.includes(n) ? n : null;
}
