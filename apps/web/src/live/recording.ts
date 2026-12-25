// Live session recording on the site (live sessions spec §4b, FR-24, FR-27; LS-REC3): the notice
// every screen shows and the record button. The database says whether the session is recorded,
// may be or always is, and whether this person may start or stop it (migration 0465); the page
// asks again every 15 seconds so a notice never lags far behind.
import { rpc, type Result } from './learner';

type Fetch = typeof fetch;

export interface RecordingNotice {
  recording: boolean;
  may_record: boolean;
  always: boolean;
  may_control: boolean;
}

/** How often the page asks again, in milliseconds. */
export const NOTICE_EVERY_MS = 15_000;

export async function recordingNotice(
  f: Fetch,
  token: string,
  session: string
): Promise<Result<RecordingNotice | null>> {
  const r = await rpc<RecordingNotice[]>(f, token, 'live_recording_notice', {
    p_session: session
  });
  return r.ok ? { ok: true, value: r.value[0] ?? null } : r;
}

export const setRecording = (f: Fetch, token: string, session: string, on: boolean) =>
  rpc<boolean>(f, token, 'live_record', { p_session: session, p_on: on });

/**
 * The line to show (FR-27): being recorded now; before joining, that it will be or may be;
 * nothing when recording isn't allowed for the session.
 */
export function noticeKey(
  n: RecordingNotice | null,
  where: 'join' | 'live'
): 'live_recording_on' | 'live_recording_always' | 'live_recording_may' | null {
  if (!n) return null;
  if (n.recording) return 'live_recording_on';
  if (where === 'join' && n.always) return 'live_recording_always';
  if (where === 'join' && n.may_record) return 'live_recording_may';
  return null;
}

/** Why the button didn't work, as a label key. */
export function recordError(error: string): string {
  if (error === 'offline') return 'live_offline';
  if (/always recorded/.test(error)) return 'live_recording_always_on';
  if (/isn't allowed/.test(error)) return 'live_recording_not_allowed';
  if (/isn't open/.test(error)) return 'live_not_open';
  return 'live_problem';
}
