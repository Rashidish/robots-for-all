// Live session recording, the egress (spec docs/specs/live-sessions.md §4b, FR-26, FR-32;
// LS-REC2a). What the session service asks the media server to record, worked out without the
// network so it can be tested: the room's tracks as the media server lists them, kept only when
// `recordedTracks` (recording.ts) allows them, one file per track, plus one small audio-and-screen
// file (the coach's voice over the shared screen) for low-data replays. Files go to the storage
// the media server's egress is set up with (our own bucket, docs/deploy.md §14), under
// `live-recordings/<recording id>/`, so a recording's files are found and deleted together.
// Also: checking that a webhook really came from our media server.
import { recordedTracks, type RecordingSource, type RoomTrack } from './recording';

/** A participant as the media server's ListParticipants (or a webhook) gives it. */
export interface MediaParticipant {
  identity?: string;
  metadata?: string;
  tracks?: { sid?: string; type?: string | number; source?: string | number }[];
}

const SOURCES: Record<string, RoomTrack['source']> = {
  CAMERA: 'camera',
  MICROPHONE: 'microphone',
  SCREEN_SHARE: 'screen_share',
  SCREEN_SHARE_AUDIO: 'screen_share_audio',
  1: 'camera',
  2: 'microphone',
  3: 'screen_share',
  4: 'screen_share_audio'
};
const ROLES = new Set<RoomTrack['role']>(['coach', 'cohost', 'learner', 'observer', 'phone']);
const IDENTITY = /^[0-9a-f]{18}$/;
const SID = /^TR_[A-Za-z0-9]{1,40}$/;

/** The participant's role from its token's metadata (token.ts); unknown roles are left out. */
function roleOf(metadata: string | undefined): RoomTrack['role'] | null {
  try {
    const role = (JSON.parse(metadata ?? '') as { role?: unknown }).role;
    return typeof role === 'string' && ROLES.has(role as RoomTrack['role'])
      ? (role as RoomTrack['role'])
      : null;
  } catch {
    return null;
  }
}

/**
 * The room's audio and video tracks. Data tracks can't be recorded by the egress (the code view
 * comes separately, LS-REC2b); a track with an unknown source, identity or role is left out.
 */
export function roomTracks(participants: readonly MediaParticipant[]): RoomTrack[] {
  const out: RoomTrack[] = [];
  for (const p of participants) {
    const role = roleOf(p.metadata);
    if (!role || !p.identity || !IDENTITY.test(p.identity)) continue;
    for (const t of p.tracks ?? []) {
      if (t.type === 'DATA' || t.type === 2) continue;
      const source = SOURCES[String(t.source ?? '')];
      if (!source || !t.sid || !SID.test(t.sid)) continue;
      out.push({ identity: p.identity, role, source, sid: t.sid });
    }
  }
  return out;
}

/** One egress to start: a single track, or the audio-and-screen file. */
export type EgressRequest =
  | { version: 'full'; track: RoomTrack; key: string }
  | {
      version: 'audio_screen';
      audio: RoomTrack;
      screen: RoomTrack;
      key: string;
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Where a recording's files go; the database checks every key starts with this. */
export const recordingPrefix = (recording: string) => `live-recordings/${recording}/`;

/**
 * The egresses still to start for a recording: one per recorded track not yet being recorded
 * (`done` holds their sids), and the audio-and-screen file once the coach's voice and screen are
 * both there (unless it was already started). Nothing when the recording id isn't a uuid.
 */
export function egressPlan(
  recording: string,
  tracks: readonly RoomTrack[],
  sources: readonly RecordingSource[],
  done: { tracks: ReadonlySet<string>; audioScreen: boolean }
): EgressRequest[] {
  if (!UUID.test(recording)) return [];
  const prefix = recordingPrefix(recording);
  const kept = recordedTracks(tracks, sources).filter((t) => t.source !== 'data');
  const out: EgressRequest[] = kept
    .filter((t) => !done.tracks.has(t.sid))
    .map((track) => ({
      version: 'full',
      track,
      key: `${prefix}${track.sid}.${track.source === 'microphone' || track.source === 'screen_share_audio' ? 'ogg' : 'webm'}`
    }));
  const audio = kept.find((t) => t.role === 'coach' && t.source === 'microphone');
  const screen = kept.find((t) => t.role === 'coach' && t.source === 'screen_share');
  if (!done.audioScreen && audio && screen) {
    out.push({ version: 'audio_screen', audio, screen, key: `${prefix}audio-and-screen.mp4` });
  }
  return out;
}

/**
 * The media server's request for one egress (Twirp, livekit.Egress). Single tracks are written as
 * they arrive (already compressed: Opus and VP8); the audio-and-screen file is encoded small, at
 * 720p, 15 frames a second and a low bitrate (FR-32).
 */
export function egressCall(room: string, r: EgressRequest): { method: string; body: object } {
  if (r.version === 'full') {
    return {
      method: 'StartTrackEgress',
      body: { room_name: room, track_id: r.track.sid, file: { filepath: r.key } }
    };
  }
  return {
    method: 'StartTrackCompositeEgress',
    body: {
      room_name: room,
      audio_track_id: r.audio.sid,
      video_track_id: r.screen.sid,
      file_outputs: [{ file_type: 'MP4', filepath: r.key }],
      advanced: {
        width: 1280,
        height: 720,
        framerate: 15,
        video_bitrate: 600,
        audio_bitrate: 48,
        video_codec: 'H264_MAIN'
      }
    }
  };
}

const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/**
 * Did this webhook come from our media server? It signs each one with our API key and secret:
 * an HS256 token in the Authorization header whose `sha256` claim is the body's hash, issued by
 * our key and not expired. Anything else is refused.
 */
export async function verifyWebhook(opts: {
  body: string;
  authorization: string | null;
  apiKey: string;
  apiSecret: string;
  now?: number;
}): Promise<boolean> {
  const jwt = (opts.authorization ?? '').replace(/^Bearer /, '');
  const parts = jwt.split('.');
  if (parts.length !== 3) return false;
  const [h, p, s] = parts as [string, string, string];
  try {
    const header = JSON.parse(new TextDecoder().decode(fromB64url(h))) as { alg?: unknown };
    if (header.alg !== 'HS256') return false;
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(opts.apiSecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      fromB64url(s),
      new TextEncoder().encode(`${h}.${p}`)
    );
    if (!ok) return false;
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(p))) as {
      iss?: unknown;
      exp?: unknown;
      nbf?: unknown;
      sha256?: unknown;
    };
    const now = Math.floor((opts.now ?? Date.now()) / 1000);
    if (claims.iss !== opts.apiKey) return false;
    if (typeof claims.exp === 'number' && claims.exp < now) return false;
    if (typeof claims.nbf === 'number' && claims.nbf > now + 60) return false;
    const hash = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(opts.body))
    );
    return claims.sha256 === toB64(hash);
  } catch {
    return false;
  }
}

/** The largest file size kept (1 TB); the database refuses more too (migration 0513). */
const MAX_BYTES = 1024 ** 4;

const sizeOf = (v: unknown): number | null => {
  const n = typeof v === 'string' && /^\d{1,13}$/.test(v) ? Number(v) : v;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= MAX_BYTES ? n : null;
};

/**
 * How many bytes an ended egress wrote (LS-REC4b2a, FR-32: storage in the capacity view), from
 * the webhook's `egressInfo`: its file results added up, else its one file, else null. Sizes come
 * as numbers or, for 64-bit fields, as strings of digits; anything else counts as unknown.
 */
export function egressBytes(info: unknown): number | null {
  if (!info || typeof info !== 'object') return null;
  const i = info as { fileResults?: unknown; file?: { size?: unknown } | null };
  if (Array.isArray(i.fileResults) && i.fileResults.length > 0) {
    let total = 0;
    for (const f of i.fileResults.slice(0, 20)) {
      const n = sizeOf((f as { size?: unknown } | null)?.size);
      if (n === null) return null;
      total += n;
    }
    return total <= MAX_BYTES ? total : null;
  }
  return sizeOf(i.file?.size);
}
