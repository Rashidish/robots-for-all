// Live session recording LS-REC2a (spec docs/specs/live-sessions.md §4b, FR-26, FR-32): what the
// session service asks the media server's egress to record, and how it reads the media server's
// webhooks. Pure, so it is tested without a media server.
//
//   * One track egress per allowed track (recordedTracks: the coach's camera, microphone and
//     screen, and the coach's phone cameras' video), stored as it arrives (already compressed,
//     no re-encoding).
//   * One small *audio and screen* version (FR-32): the coach's microphone with the screen being
//     shared (or the microphone alone), encoded small for replay on a phone. A new screen share
//     replaces it with a new part.
//   * Files go to our own bucket under `live/<recording>/`; replays are served from our domain.
//   * The webhook is signed by the media server with our API secret (a JWT holding the body's
//     SHA-256), so nobody else can tell the service that a track was published.
import { type RecordingSource, type RoomTrack, recordedTracks } from './recording';

/** A participant as the media server lists it (ListParticipants, or a webhook's participant). */
export interface MediaParticipant {
  identity?: string;
  metadata?: string;
  tracks?: { sid?: string; source?: string | number; type?: string | number }[];
}

const SOURCES: Record<string, RoomTrack['source']> = {
  CAMERA: 'camera',
  MICROPHONE: 'microphone',
  SCREEN_SHARE: 'screen_share',
  SCREEN_SHARE_AUDIO: 'screen_share_audio',
  // The media server's numbers for the same sources.
  '1': 'camera',
  '2': 'microphone',
  '3': 'screen_share',
  '4': 'screen_share_audio'
};
const ROLES = new Set<RoomTrack['role']>([
  'coach',
  'cohost',
  'learner',
  'observer',
  'phone',
  'talker'
]);
const SID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * The room's media tracks with each participant's role from its token's metadata. A participant
 * whose role can't be read counts as a learner, so it is never recorded.
 */
export function roomTracks(participants: readonly MediaParticipant[]): RoomTrack[] {
  const out: RoomTrack[] = [];
  for (const p of participants) {
    if (typeof p.identity !== 'string') continue;
    let role: RoomTrack['role'] = 'learner';
    try {
      const r = (JSON.parse(p.metadata ?? '{}') as { role?: unknown }).role;
      if (typeof r === 'string' && ROLES.has(r as RoomTrack['role'])) role = r as RoomTrack['role'];
    } catch {
      // Unreadable: a learner.
    }
    for (const t of p.tracks ?? []) {
      const source = SOURCES[String(t.source ?? '')];
      if (!source || typeof t.sid !== 'string' || !SID.test(t.sid)) continue;
      out.push({ identity: p.identity, role, source, sid: t.sid });
    }
  }
  return out;
}

/** An egress the service keeps a record of (`live_recording_media_active`). */
export interface ActiveEgress {
  egress_id: string;
  kind: 'track' | 'audio_screen';
  track_sid: string | null;
  audio_sid: string | null;
}

export type EgressStart =
  | { kind: 'track'; track: RoomTrack; key: string }
  | { kind: 'audio_screen'; audio: RoomTrack; screen: RoomTrack | null; key: string };

export interface EgressPlan {
  start: EgressStart[];
  /** Egress ids to stop: an audio-and-screen part a new screen replaces. */
  stop: string[];
}

const extension = (t: RoomTrack) => (t.source === 'microphone' ? 'ogg' : 'webm');

/**
 * What to start and stop now: a track egress for each allowed track not yet recorded, and the
 * audio-and-screen version when the coach's microphone is there and the screen has changed.
 * `stamp` keeps part names apart (the time, from the caller).
 */
export function planEgress(
  recording: string,
  tracks: readonly RoomTrack[],
  sources: readonly RecordingSource[],
  active: readonly ActiveEgress[],
  stamp: number
): EgressPlan {
  const allowed = recordedTracks(tracks, sources).filter((t) => t.source !== 'data');
  const recorded = new Set(active.filter((a) => a.kind === 'track').map((a) => a.track_sid));
  const start: EgressStart[] = allowed
    .filter((t) => !recorded.has(t.sid))
    .map((t) => ({
      kind: 'track',
      track: t,
      key: `live/${recording}/track-${t.sid}.${extension(t)}`
    }));
  const stop: string[] = [];
  const coach = allowed.filter((t) => t.role === 'coach');
  const audio = coach.find((t) => t.source === 'microphone');
  const screen = coach.find((t) => t.source === 'screen_share') ?? null;
  const version = active.find((a) => a.kind === 'audio_screen');
  if (audio) {
    const same =
      version && version.audio_sid === audio.sid && version.track_sid === (screen?.sid ?? null);
    // An audio-only part is kept until a screen comes; a screen part until the screen changes.
    const keep = same || (version && version.audio_sid === audio.sid && !screen);
    if (!keep) {
      if (version) stop.push(version.egress_id);
      start.push({
        kind: 'audio_screen',
        audio,
        screen,
        key: `live/${recording}/version-${stamp}.mp4`
      });
    }
  }
  return { start, stop };
}

/** Where the egress writes: our own bucket through its S3 interface. */
export interface Bucket {
  endpoint: string;
  bucket: string;
  accessKey: string;
  secret: string;
}

const s3 = (b: Bucket) => ({
  access_key: b.accessKey,
  secret: b.secret,
  region: 'auto',
  endpoint: b.endpoint,
  bucket: b.bucket,
  force_path_style: true
});

/** The media server's method and request for one egress (its Twirp API). */
export function egressRequest(
  room: string,
  e: EgressStart,
  bucket: Bucket
): { method: 'StartTrackEgress' | 'StartTrackCompositeEgress'; body: object } {
  if (e.kind === 'track') {
    return {
      method: 'StartTrackEgress',
      body: { room_name: room, track_id: e.track.sid, file: { filepath: e.key, s3: s3(bucket) } }
    };
  }
  return {
    method: 'StartTrackCompositeEgress',
    body: {
      room_name: room,
      audio_track_id: e.audio.sid,
      ...(e.screen ? { video_track_id: e.screen.sid } : {}),
      file_outputs: [{ file_type: 'MP4', filepath: e.key, s3: s3(bucket) }],
      // Small for a phone (FR-32): a screen is readable at 720p and 10 frames a second.
      advanced: {
        width: 1280,
        height: 720,
        framerate: 10,
        video_bitrate: 600,
        audio_bitrate: 48,
        video_codec: 'H264_MAIN',
        audio_codec: 'OPUS'
      }
    }
  };
}

/** A webhook event, as far as the service reads it. */
export type HookEvent =
  | { kind: 'changed'; room: string }
  | { kind: 'ended'; egress: string; ok: boolean; bytes: number | null }
  | { kind: 'other' };

const ENDED_OK = new Set(['EGRESS_COMPLETE', '3']);
const ENDED_BAD = new Set([
  'EGRESS_FAILED',
  'EGRESS_ABORTED',
  'EGRESS_LIMIT_REACHED',
  '4',
  '5',
  '6'
]);

/** Reads a webhook's body (the media server's JSON; ids and enums as it writes them). */
export function readHook(body: unknown): HookEvent {
  if (!body || typeof body !== 'object') return { kind: 'other' };
  const b = body as {
    event?: unknown;
    room?: { name?: unknown };
    egressInfo?: Record<string, unknown>;
    egress_info?: Record<string, unknown>;
  };
  if (b.event === 'track_published' || b.event === 'participant_joined') {
    const room = b.room?.name;
    return typeof room === 'string' && /^[0-9a-f]{32}$/.test(room)
      ? { kind: 'changed', room }
      : { kind: 'other' };
  }
  if (b.event === 'egress_ended' || b.event === 'egress_updated') {
    const info = b.egressInfo ?? b.egress_info;
    const egress = info?.egressId ?? info?.egress_id;
    const status = String(info?.status ?? '');
    if (typeof egress !== 'string' || !SID.test(egress)) return { kind: 'other' };
    if (!ENDED_OK.has(status) && !ENDED_BAD.has(status)) return { kind: 'other' };
    const ok = ENDED_OK.has(status);
    const files = (info?.fileResults ?? info?.file_results ?? []) as { size?: unknown }[];
    const track = (info?.file ?? null) as { size?: unknown } | null;
    const sizes = [...(Array.isArray(files) ? files : []), ...(track ? [track] : [])]
      .map((f) => Number(f?.size))
      .filter((n) => Number.isFinite(n) && n >= 0);
    return {
      kind: 'ended',
      egress,
      ok,
      bytes: ok && sizes.length ? sizes.reduce((a, n) => a + n, 0) : null
    };
  }
  return { kind: 'other' };
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const utf8 = (s: string) => new TextEncoder().encode(s);

/**
 * Checks a webhook's signature: an HS256 JWT from our API key, in its time, whose `sha256` is the
 * body's SHA-256 (base64). False for anything else.
 */
export async function verifyHook(opts: {
  auth: string | null;
  body: string;
  apiKey: string;
  apiSecret: string;
  now: number;
}): Promise<boolean> {
  const token = (opts.auth ?? '').replace(/^Bearer /, '');
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [h, p, sig] = parts as [string, string, string];
  try {
    const header = JSON.parse(new TextDecoder().decode(fromB64url(h))) as { alg?: unknown };
    if (header.alg !== 'HS256') return false;
    const key = await crypto.subtle.importKey(
      'raw',
      utf8(opts.apiSecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    if (!(await crypto.subtle.verify('HMAC', key, fromB64url(sig), utf8(`${h}.${p}`)))) {
      return false;
    }
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(p))) as {
      iss?: unknown;
      exp?: unknown;
      nbf?: unknown;
      sha256?: unknown;
    };
    const now = Math.floor(opts.now / 1000);
    if (claims.iss !== opts.apiKey) return false;
    if (typeof claims.exp !== 'number' || claims.exp < now - 30) return false;
    if (typeof claims.nbf === 'number' && claims.nbf > now + 30) return false;
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(opts.body)));
    return claims.sha256 === b64(digest);
  } catch {
    return false;
  }
}
