// Live session recording on the pages (live sessions spec §4b, FR-24, FR-27; LS-REC3). Every
// screen in a session (the studio, the learner's and observer's page, and the screen before
// joining) asks the database whether the session is being recorded (`live_recording_notice`,
// migration 0474) and shows the red sign with its fixed line of text; the coach, a co-host or
// the class's staff get the record button where the back office allows it, and never a stop
// button when the session is always recorded (FR-25). The database checks everything again.
import { rpc, type Result } from './learner';

type Fetch = typeof fetch;

export interface RecordingNotice {
  /** Being recorded now. */
  recording: boolean;
  /** The back office allows recording this session. */
  may_record: boolean;
  /** Always recorded (FR-25): nobody here can stop it. */
  always: boolean;
  /** The caller may press the record button. */
  may_control: boolean;
}

/** Null when the caller isn't in the session (the database says nothing). */
export async function recordingNotice(
  f: Fetch,
  token: string,
  session: string
): Promise<Result<RecordingNotice | null>> {
  const r = await rpc<RecordingNotice[]>(f, token, 'live_recording_notice', { p_session: session });
  return r.ok ? { ok: true, value: r.value?.[0] ?? null } : r;
}

/** The record button: on or off, through the session service (it starts the egress). */
export async function setRecording(
  f: Fetch,
  token: string,
  session: string,
  on: boolean
): Promise<Result<{ recording: boolean; media: boolean }>> {
  try {
    const res = await f('/live/api/record', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ session, on })
    });
    const text = await res.text();
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const p = parsed as { message?: unknown } | null;
      return { ok: false, error: String(p?.message ?? res.status) };
    }
    return { ok: true, value: parsed as { recording: boolean; media: boolean } };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

/**
 * What a screen says (FR-27): `on` while recording (the red sign and the fixed line), `may` before
 * joining a session the back office allows to be recorded, nothing otherwise.
 */
export function noticeKind(n: RecordingNotice | null, beforeJoining = false): 'on' | 'may' | null {
  if (!n) return null;
  if (n.recording) return 'on';
  if (beforeJoining && (n.may_record || n.always)) return 'may';
  return null;
}

/** The button the caller gets: start, stop, or none (always recorded, or not allowed). */
export function buttonKind(n: RecordingNotice | null): 'start' | 'stop' | null {
  if (!n || !n.may_record) return null;
  if (n.always) return null;
  if (!n.may_control) return null;
  return n.recording ? 'stop' : 'start';
}

/** How often a session's screens ask again. */
export const NOTICE_POLL_MS = 10000;
