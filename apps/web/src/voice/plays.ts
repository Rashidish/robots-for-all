// Voice plays (docs/specs/voice.md VO-12, migration 0247): one play is queued on the phone when a
// page starts reading, and the queue is sent signed out to /db/ when online, like the print
// counter (impact/prints.ts): no session, no cookie, no account id, only "learner" or "adult"
// when someone is signed in on the phone. The counts are for impact reports (minimum group 10).
import { whoHint } from '../impact/prints';

export interface VoicePlay {
  /** `<kind>.<id>`, e.g. cyber.one-time-codes. */
  item: string;
  voice: 'recording' | 'phone';
  language: string;
  /** The day it played (YYYY-MM-DD), so a queued play counts on its own day. */
  day: string;
}

export const PLAYS_KEY = 'rfa-voice-plays';
/** Kept on the phone at most; older ones are dropped. */
export const PLAYS_MAX = 100;
const BATCH = 20;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readPlays(store: Store | null): VoicePlay[] {
  try {
    const v = JSON.parse(store?.getItem(PLAYS_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as VoicePlay[]) : [];
  } catch {
    return [];
  }
}

function writePlays(store: Store | null, q: VoicePlay[]): void {
  try {
    if (q.length === 0) store?.removeItem(PLAYS_KEY);
    else store?.setItem(PLAYS_KEY, JSON.stringify(q.slice(-PLAYS_MAX)));
  } catch {
    // Storage full or blocked: this play just isn't counted.
  }
}

export function queuePlay(store: Store | null, play: VoicePlay): void {
  writePlays(store, [...readPlays(store), play]);
}

/** Sends the queue in batches, signed out; on a failure the rest wait for the next try. */
export async function sendPlays(
  store: Store | null,
  post: typeof fetch,
  session: Pick<Storage, 'getItem'> | null = null
): Promise<number> {
  let sent = 0;
  const who = whoHint(store, session);
  for (;;) {
    const batch = readPlays(store).slice(0, BATCH);
    if (batch.length === 0) return sent;
    let ok: boolean;
    try {
      const r = await post('/db/rest/v1/rpc/count_voice_plays', {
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
    writePlays(store, readPlays(store).slice(batch.length));
    sent += batch.length;
  }
}
