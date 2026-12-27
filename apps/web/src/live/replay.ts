// Replays of live session recordings for an organisation's teachers and coaches (live sessions
// spec §4b, FR-28, FR-32; LS-REC4b1). The list comes from the database through /db/
// (`live_recordings_list`, migration 0474: only copies the caller may open); playing one goes to
// the session service (/live/api/replay), which asks the database again, writes the audit log
// and gives short-lived links on our own domain, the small audio-and-screen file first.
// Captions (LS-REC4b2c1, FR-33) come with the replay, cleaned again here into cues (times and
// plain words), shown under the player and as a transcript; a teacher or the coach adds them.
import {
  cleanCaptions,
  parseCaptions,
  type Cue,
  type Problem
} from '../../../../packages/live/src/captions';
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

export interface Captions {
  lang: string;
  cues: Cue[];
}

export interface Replay {
  files: ReplayFile[];
  timeline: TimelineEntry[];
  captions: Captions[];
}

/** The captions the session service gave, cleaned into cues; a file that can't be read is left out. */
export function readCaptions(raw: unknown): Captions[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((c: { lang?: unknown; vtt?: unknown } | null) => {
    if (typeof c?.lang !== 'string' || !/^[a-z]{2,3}$/.test(c.lang)) return [];
    if (typeof c.vtt !== 'string') return [];
    const { cues } = parseCaptions(c.vtt);
    return cues.length ? [{ lang: c.lang, cues }] : [];
  });
}

/** The cue showing at a moment of the replay, or null. */
export function cueAt(cues: Cue[], ms: number): Cue | null {
  let found: Cue | null = null;
  for (const c of cues) {
    if (c.startMs > ms) break;
    if (c.endMs > ms) found = c;
  }
  return found;
}

/**
 * Adds a recording's captions from a WebVTT file (the database checks who may and audits it);
 * the file is cleaned first, so its problems are given back in plain words before anything is
 * sent. An empty text removes them.
 */
export async function saveCaptions(
  f: Fetch,
  token: string,
  recording: string,
  text: string,
  lang = 'en'
): Promise<Result<number> | { ok: false; error: 'captions'; problems: Problem[] }> {
  let vtt = '';
  let count = 0;
  if (text.trim()) {
    const clean = cleanCaptions(text);
    if (!clean.ok) return { ok: false, error: 'captions', problems: clean.problems };
    vtt = clean.vtt;
    count = clean.cues;
  }
  const r = await rpc<null>(f, token, 'live_recording_captions_set', {
    p_recording: recording,
    p_use: 'organisation',
    p_lang: lang,
    p_vtt: vtt
  });
  return r.ok ? { ok: true, value: count } : r;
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
        timeline: Array.isArray(r?.timeline) ? r.timeline : [],
        captions: readCaptions((parsed as { captions?: unknown } | null)?.captions)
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
