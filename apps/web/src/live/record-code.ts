// The shared code in a recording (live sessions spec §4b, FR-26; LS-REC2b). The track egress
// can't record the data channel, so while the coach shows code the studio also hands the program
// to the database (`live_recording_code`, migration 0491), which keeps it only while a recording
// is open. At most one call every 2 seconds, the latest program winning; when nothing is being
// recorded the studio waits 30 seconds before asking again (on the next change or the studio's
// own refresh), so a session that isn't recorded costs almost nothing.
import type { CodeMessage } from './code';

export type RecordedCode = Extract<CodeMessage, { t: 'code' } | { t: 'hide' }>;

/** True: kept. False: nothing is being recorded. Null: the call failed. */
export type SendRecorded = (m: RecordedCode) => Promise<boolean | null>;

export interface CodeRecorder {
  /** The program now shown (or hidden). */
  offer(m: RecordedCode): void;
  /** The studio's refresh: tries again once the wait is over, never sooner. */
  poke(): void;
  /** A recording just started (LS-REC3): send the program now, whatever the wait. */
  fresh(): void;
}

export const RECORD_EVERY_MS = 2000;
export const RECORD_IDLE_MS = 30000;

export function codeRecorder(
  send: SendRecorded,
  opts: {
    now?: () => number;
    setTimer?: (f: () => void, ms: number) => unknown;
    every?: number;
    idle?: number;
  } = {}
): CodeRecorder {
  const now = opts.now ?? Date.now;
  const setTimer = opts.setTimer ?? ((f, ms) => setTimeout(f, ms));
  const every = opts.every ?? RECORD_EVERY_MS;
  const idle = opts.idle ?? RECORD_IDLE_MS;
  let latest: RecordedCode | null = null;
  let pending = false;
  let busy = false;
  let timer = false;
  let next = 0;

  const flush = async (wait: boolean) => {
    if (!pending || !latest || busy) return;
    const left = next - now();
    if (left > 0) {
      if (wait && !timer) {
        timer = true;
        setTimer(() => {
          timer = false;
          void flush(false);
        }, left);
      }
      return;
    }
    busy = true;
    pending = false;
    const m = latest;
    let r: boolean | null;
    try {
      r = await send(m);
    } catch {
      r = null;
    }
    busy = false;
    if (r === true) {
      next = now() + every;
      // A newer program came while this one was on its way.
      if (pending) void flush(true);
    } else {
      next = now() + idle;
      pending = true;
    }
  };

  return {
    offer(m) {
      latest = m;
      pending = true;
      void flush(true);
    },
    poke() {
      void flush(false);
    },
    fresh() {
      next = 0;
      if (latest) pending = true;
      void flush(true);
    }
  };
}
