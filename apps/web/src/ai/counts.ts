// Models trained, counted for impact reporting (docs/specs/ai-lab.md AI-26, migration 0280): the
// first time a page trains a model, and the first time it sends one to the code editor, one count
// is queued on the phone and sent signed out to /db/ when online, like Read to me plays
// (voice/plays.ts): no session, no cookie, no account id, only "learner" or "adult" when someone
// is signed in on the phone. Only the kind of model is sent: never samples, words, sounds or
// pictures (AI-6). The counts feed impact reports (minimum group 10).
import { countAction } from '../impact/actions';
import { whoHint } from '../impact/prints';
import type { AiTrainer } from './trainers';

export type AiCountItem = AiTrainer | 'maze';
export type AiCountKind = 'trained' | 'to_code';

export interface AiCount {
  item: AiCountItem;
  kind: AiCountKind;
  language: string;
  /** The day it happened (YYYY-MM-DD), so a queued count counts on its own day. */
  day: string;
}

export const COUNTS_KEY = 'rfa-ai-counts';
/** Kept on the phone at most; older ones are dropped. */
export const COUNTS_MAX = 100;
const BATCH = 20;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readCounts(store: Store | null): AiCount[] {
  try {
    const v = JSON.parse(store?.getItem(COUNTS_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as AiCount[]) : [];
  } catch {
    return [];
  }
}

function writeCounts(store: Store | null, q: AiCount[]): void {
  try {
    if (q.length === 0) store?.removeItem(COUNTS_KEY);
    else store?.setItem(COUNTS_KEY, JSON.stringify(q.slice(-COUNTS_MAX)));
  } catch {
    // Storage full or blocked: this one just isn't counted.
  }
}

/** Sends the queue in batches, signed out; on a failure the rest wait for the next try. */
export async function sendCounts(
  store: Store | null,
  post: typeof fetch,
  session: Pick<Storage, 'getItem'> | null = null
): Promise<number> {
  let sent = 0;
  const who = whoHint(store, session);
  for (;;) {
    const batch = readCounts(store).slice(0, BATCH);
    if (batch.length === 0) return sent;
    let ok: boolean;
    try {
      const r = await post('/db/rest/v1/rpc/count_ai_models', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ p_events: batch, p_who: who })
      });
      ok = r.ok;
    } catch {
      ok = false;
    }
    if (!ok) return sent;
    writeCounts(store, readCounts(store).slice(batch.length));
    sent += batch.length;
  }
}

/** What this page has counted already, so training again or retesting adds nothing. */
const counted = new Set<string>();
/** The same, for the use counts' learning actions (IR-8b). */
const used = new Set<string>();
/** One send at a time, so two counts close together are never sent twice. */
let sending: Promise<unknown> = Promise.resolve();

/**
 * Counts a model once per page: queues it and tries to send. Returns whether it was queued.
 * `store` and `post` default to the browser's; tests pass their own.
 */
export function countAiModel(
  item: AiCountItem,
  kind: AiCountKind,
  opts: {
    store?: Store | null;
    session?: Pick<Storage, 'getItem'> | null;
    post?: typeof fetch;
    language?: string;
    day?: string;
    /** Whether counting is on; by default, whether the page has AiCounting's marker. */
    on?: boolean;
  } = {}
): boolean {
  const key = `${item}.${kind}`;
  // Impact reporting IR-8b: a model trained, once per page, under the use counts' own switch.
  if (kind === 'trained' && !used.has(key)) {
    used.add(key);
    countAction('model_trained');
  }
  const on =
    opts.on ??
    (typeof document !== 'undefined' && document.querySelector('[data-ai-counting]') !== null);
  if (!on || counted.has(key)) return false;
  counted.add(key);
  const hasWindow = typeof window !== 'undefined';
  let store: Store | null = null;
  let session: Pick<Storage, 'getItem'> | null = null;
  try {
    store = opts.store !== undefined ? opts.store : hasWindow ? window.localStorage : null;
    session = opts.session !== undefined ? opts.session : hasWindow ? window.sessionStorage : null;
  } catch {
    // Blocked storage: nothing is counted.
  }
  const language =
    opts.language ?? (typeof document !== 'undefined' ? document.documentElement.lang : '') ?? '';
  const day = opts.day ?? new Date().toISOString().slice(0, 10);
  writeCounts(store, [...readCounts(store), { item, kind, language: language || 'en', day }]);
  const post = opts.post ?? (hasWindow ? fetch.bind(window) : null);
  if (post) sending = sending.then(() => sendCounts(store, post, session));
  return true;
}

/** For tests: forget what this page has counted. */
export function resetCounted(): void {
  counted.clear();
  used.clear();
}
