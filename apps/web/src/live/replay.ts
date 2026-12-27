// Replays of live session recordings for an organisation's teachers and coaches (live sessions
// spec §4b, FR-28, FR-32; LS-REC4b1). The list comes from the database through /db/
// (`live_recordings_list`, migration 0474: only copies the caller may open); playing one goes to
// the session service (/live/api/replay), which asks the database again, writes the audit log
// and gives short-lived links on our own domain, the small audio-and-screen file first.
import { rpc, type Result } from './learner';

type Fetch = typeof fetch;

export interface RecordingRow {
  id: string;
  title: string;
  organisation_id: string | null;
  started_at: string;
  stopped_at: string | null;
  status: 'recording' | 'processing' | 'ready' | 'failed';
  always: boolean;
  delete_after: string | null;
}

export interface ReplayFile {
  version: 'full' | 'audio_screen';
  source: string;
  url: string;
}

export interface TimelineEntry {
  at_ms: number;
  kind: 'code' | 'hide' | 'question' | 'question_shown' | 'hand';
  body: string | null;
  program: { name?: unknown } | null;
}

export interface Replay {
  files: ReplayFile[];
  timeline: TimelineEntry[];
}

/** The organisation's recordings the caller may replay, newest first. */
export async function myRecordings(f: Fetch, token: string): Promise<Result<RecordingRow[]>> {
  const r = await rpc<RecordingRow[]>(f, token, 'live_recordings_list', { p_use: 'organisation' });
  return r.ok ? { ok: true, value: r.value ?? [] } : r;
}

/** Plays one recording (audited by the database). */
export async function playRecording(
  f: Fetch,
  token: string,
  recording: string
): Promise<Result<Replay>> {
  try {
    const res = await f('/live/api/replay', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ recording, use: 'organisation' })
    });
    const text = await res.text();
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const p = parsed as { message?: unknown } | null;
      return { ok: false, error: String(p?.message ?? res.status) };
    }
    const r = parsed as Partial<Replay> | null;
    return {
      ok: true,
      value: {
        files: Array.isArray(r?.files) ? r.files : [],
        timeline: Array.isArray(r?.timeline) ? r.timeline : []
      }
    };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

/** The audio-and-screen file first (FR-32), then the full tracks. */
export function firstFile(files: ReplayFile[]): ReplayFile | null {
  return files.find((f) => f.version === 'audio_screen') ?? files[0] ?? null;
}

/** "m:ss" or "h:mm:ss" from the start of the recording. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * A timeline entry as a label key and its words: a shown question's words, a shared program's
 * name; never who asked (the database keeps no one's name, FR-26).
 */
export function timelineLine(e: TimelineEntry): { key: string; text: string | null } {
  switch (e.kind) {
    case 'code': {
      const name = typeof e.program?.name === 'string' ? e.program.name.slice(0, 80) : null;
      return { key: 'live_replay_code', text: name };
    }
    case 'hide':
      return { key: 'live_replay_hide', text: null };
    case 'question':
      return { key: 'live_replay_question', text: null };
    case 'question_shown':
      return { key: 'live_replay_question_shown', text: e.body };
    default:
      return { key: 'live_replay_hand', text: null };
  }
}
