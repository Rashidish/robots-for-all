// Live session recording LS-REC2a (spec docs/specs/live-sessions.md §4b, FR-24, FR-26, FR-32): the
// session service starts and stops the media server's egress of the coach's tracks.
//   POST /live/api/record {session, on}  as the host, a co-host or the class's staff: the database
//                                        decides (`live_record`), then the egress follows
//   POST /live/api/hook                  the media server's webhook (signed with our API secret):
//                                        a track was published (record it if it is the coach's),
//                                        or an egress ended (keep its size)
//   scheduled, every hour                tidy up, and delete the files of recordings with no copy
//                                        left from our bucket
// The database names the sources (only the coach and the coach's phone cameras, migration 0465);
// packages/live recordedTracks checks the room's tracks again before anything is recorded. Nothing
// is recorded while the `live_recording` legal switch is off: the database names no sources.
import {
  type ActiveEgress,
  type Bucket,
  egressRequest,
  type MediaParticipant,
  planEgress,
  readHook,
  roomTracks,
  verifyHook
} from '../../../packages/live/src/egress';
import type { RecordingSource } from '../../../packages/live/src/recording';
import { adminToken } from '../../../packages/live/src/token';
import type { Deps, Env } from './handler';

/** Our recordings bucket (R2), for deleting files whose time has ended. */
export interface RecordingsBucket {
  delete(keys: string | string[]): Promise<void>;
}

const json = (status: number, body: unknown = null): Response =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });

const bucketOf = (env: Env): Bucket | null =>
  env.RECORDING_S3_ENDPOINT &&
  env.RECORDING_S3_BUCKET &&
  env.RECORDING_S3_KEY &&
  env.RECORDING_S3_SECRET
    ? {
        endpoint: env.RECORDING_S3_ENDPOINT,
        bucket: env.RECORDING_S3_BUCKET,
        accessKey: env.RECORDING_S3_KEY,
        secret: env.RECORDING_S3_SECRET
      }
    : null;

/** Calls a database function as the service (service role only). */
async function service<T>(env: Env, deps: Deps, name: string, args: object): Promise<T | null> {
  if (!env.SUPABASE_SERVICE_KEY) return null;
  try {
    const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_KEY,
        authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify(args)
    });
    if (!res.ok) return null;
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  } catch {
    return null;
  }
}

/** The media server's Twirp API with a one-minute token for this room. */
async function media<T>(
  env: Env,
  deps: Deps,
  service: 'RoomService' | 'Egress',
  method: string,
  room: string,
  body: object
): Promise<T | null> {
  try {
    const token = await adminToken({
      apiKey: env.LIVEKIT_API_KEY,
      apiSecret: env.LIVEKIT_API_SECRET,
      room,
      record: service === 'Egress',
      now: (deps.now ?? Date.now)()
    });
    const base = env.LIVEKIT_URL.replace(/^ws/, 'http').replace(/\/+$/, '');
    const res = await deps.fetch(`${base}/twirp/livekit.${service}/${method}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface Target {
  recording: string;
  room: string;
  identity: string;
  kind: 'coach' | 'phone';
}

/**
 * Records what should be recorded now in a session (by id) or a room (from a webhook): a track
 * egress per allowed track and the audio-and-screen version. True when nothing went wrong.
 */
export async function syncEgress(
  env: Env,
  deps: Deps,
  where: { session: string } | { room: string }
): Promise<boolean> {
  const bucket = bucketOf(env);
  if (!bucket) return false;
  const args =
    'session' in where
      ? { p_session: where.session, p_room: null }
      : { p_session: null, p_room: where.room };
  const target = await service<Target[]>(env, deps, 'live_recording_target', args);
  if (!target) return false;
  const first = target[0];
  if (!first) return true; // Not recording: nothing to do.
  const sources: RecordingSource[] = target
    .filter((t) => t.recording === first.recording)
    .map((t) => ({ identity: t.identity, kind: t.kind }));
  const listed = await media<{ participants?: MediaParticipant[] }>(
    env,
    deps,
    'RoomService',
    'ListParticipants',
    first.room,
    { room: first.room }
  );
  if (!listed) return false;
  const active =
    (await service<(ActiveEgress & { recording: string; recording_open: boolean })[]>(
      env,
      deps,
      'live_recording_media_active',
      args
    )) ?? [];
  const plan = planEgress(
    first.recording,
    roomTracks(listed.participants ?? []),
    sources,
    active.filter((a) => a.recording === first.recording && a.recording_open),
    (deps.now ?? Date.now)()
  );
  let ok = true;
  for (const egress of plan.stop) {
    ok = (await stopOne(env, deps, first.room, egress)) && ok;
  }
  for (const e of plan.start) {
    const { method, body } = egressRequest(first.room, e, bucket);
    const info = await media<{ egress_id?: string; egressId?: string }>(
      env,
      deps,
      'Egress',
      method,
      first.room,
      body
    );
    const id = info?.egress_id ?? info?.egressId;
    if (typeof id !== 'string') {
      ok = false;
      continue;
    }
    const kept = await service<boolean>(env, deps, 'live_recording_media_add', {
      p_recording: first.recording,
      p_egress: id,
      p_kind: e.kind,
      p_track: e.kind === 'track' ? e.track.sid : (e.screen?.sid ?? null),
      p_audio: e.kind === 'audio_screen' ? e.audio.sid : null,
      p_key: e.key
    });
    // Refused (the recording stopped, or another webhook started the same one): stop it again.
    if (kept !== true)
      await media(env, deps, 'Egress', 'StopEgress', first.room, { egress_id: id });
  }
  return ok;
}

async function stopOne(env: Env, deps: Deps, room: string, egress: string): Promise<boolean> {
  await service(env, deps, 'live_recording_media_stopping', { p_egress: egress });
  return (await media(env, deps, 'Egress', 'StopEgress', room, { egress_id: egress })) !== null;
}

/** Stops the egresses of a session's recordings that have stopped (the record button, off). */
export async function stopEgress(env: Env, deps: Deps, session: string): Promise<boolean> {
  const active = await service<
    (ActiveEgress & { recording: string; recording_open: boolean; room: string })[]
  >(env, deps, 'live_recording_media_active', { p_session: session, p_room: null });
  if (!active) return false;
  let ok = true;
  for (const a of active.filter((x) => !x.recording_open)) {
    ok = (await stopOne(env, deps, a.room, a.egress_id)) && ok;
  }
  return ok;
}

/** The media server's webhook (signed). Always 200 for a signed hook, so it isn't retried. */
export async function hook(request: Request, env: Env, deps: Deps): Promise<Response> {
  if (Number(request.headers.get('content-length') ?? 0) > 65_536) return json(413);
  const body = await request.text();
  if (body.length > 65_536) return json(413);
  const signed = await verifyHook({
    auth: request.headers.get('authorization'),
    body,
    apiKey: env.LIVEKIT_API_KEY,
    apiSecret: env.LIVEKIT_API_SECRET,
    now: (deps.now ?? Date.now)()
  });
  if (!signed) return json(401);
  let event: ReturnType<typeof readHook>;
  try {
    event = readHook(JSON.parse(body));
  } catch {
    return json(400);
  }
  if (event.kind === 'changed') {
    await syncEgress(env, deps, { room: event.room });
  } else if (event.kind === 'ended') {
    await service(env, deps, 'live_recording_media_done', {
      p_egress: event.egress,
      p_ok: event.ok,
      p_bytes: event.bytes
    });
  }
  return json(200, { ok: true });
}

/**
 * Every hour: egresses never reported fail, stopped recordings settle, and the files of
 * recordings with no copy left in its time are deleted from our bucket (FR-29).
 */
export async function tidyRecordings(env: Env, deps: Deps): Promise<number> {
  await service(env, deps, 'live_recording_media_tidy', {});
  if (!env.RECORDINGS) return 0;
  const gone = await service<{ storage_key: string }[]>(env, deps, 'live_recording_media_gone', {});
  const keys = (gone ?? [])
    .map((g) => g.storage_key)
    .filter((k) => /^live\/[0-9a-f-]{36}\/[A-Za-z0-9_.-]{1,96}$/.test(k));
  let removed = 0;
  for (let i = 0; i < keys.length; i += 100) {
    const part = keys.slice(i, i + 100);
    try {
      await env.RECORDINGS.delete(part);
    } catch {
      continue; // Kept for the next hour.
    }
    await service(env, deps, 'live_recording_media_removed', { p_keys: part });
    removed += part.length;
  }
  return removed;
}
