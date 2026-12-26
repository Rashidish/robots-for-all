// The live sessions service (live sessions spec §10.2, FR-3, FR-4, FR-14, ADR-0022), on our own
// hostname at /live/api/ (the pages live at /live/). The database (migration 0236) decides
// everything: who may join, who waits, who was removed. This Worker is the only holder of the media server's key, so it turns the
// database's answer into a join token, and takes people off the media server when they are
// removed or the session ends.
//   POST /live/api/join    {session}           as the person: waiting, or a 10-minute join token
//   POST /live/api/remove  {session, identity} as the host or a co-host
//   POST /live/api/end     {session}           as the host or a co-host
//   POST /live/api/mic     {session, identity, on} as the host or a co-host: allow or stop one
//                          learner's mic; identity null and on false mutes everyone (FR-4, FR-14)
//   POST /live/api/uncohost {session, user} as the host: take the co-host role back and end the
//                          person's connection (FR-13, LS-4c)
//   POST /live/api/cam     {code}              a phone camera, no sign-in: a single-use code from
//                          the studio for a token that can only send video (FR-6, LS-5a)
//   POST /live/api/uncam   {session, camera}   as the host or a co-host: remove a phone camera
//   POST /live/api/record  {session, on}       as the host, a co-host or the class's staff: the
//                          record button (FR-24); starts or stops the egress (LS-REC2a)
//   POST /live/api/media-events                the media server's webhooks, signed with our key:
//                          a new track while recording starts its egress; an ended egress
//                          closes its file (LS-REC2a)
//   POST /live/api/replay  {recording, use, why} as someone who may open that copy: the
//                          recording's finished files as replay links, audio and screen first,
//                          and its timeline (LS-REC4b1; audited by the database)
//   GET  /live/api/replay/<link>                a replay link: the file from the recordings
//                          bucket, with byte ranges, for a few hours (LS-REC4b1)
// Clean-up (scheduled, LS-REC2b): recordings past their time are deleted (migration 0474's purge)
// and their files removed from the recordings bucket.
// Waiting learners get no token at all, so they receive nothing until they are admitted.
import {
  egressCall,
  egressPlan,
  roomTracks,
  verifyWebhook,
  type MediaParticipant
} from '../../../packages/live/src/egress';
import type { RecordingSource } from '../../../packages/live/src/recording';
import { byteRange, readReplay, replayType, signReplay } from '../../../packages/live/src/replay';
import {
  adminToken,
  joinToken,
  recordToken,
  type LiveRole
} from '../../../packages/live/src/token';

export interface Env {
  SUPABASE_URL: string;
  /** The public key, to ask the database as the person. */
  SUPABASE_ANON_KEY: string;
  /** The media server's address for browsers (wss://…) and its API key and secret. */
  LIVEKIT_URL: string;
  LIVEKIT_API_KEY: string;
  LIVEKIT_API_SECRET: string;
  /**
   * Recording only (LS-REC2a): the service key, for the recording's files and the media server's
   * webhooks, which come with no person. Unset, nothing is recorded on the media server.
   */
  SUPABASE_SERVICE_KEY?: string;
  /**
   * Recording only: the recordings bucket the egress writes to, for deleting files (LS-REC2b)
   * and replaying them (LS-REC4b1).
   */
  RECORDINGS?: Bucket;
}

/** The part of an R2 bucket the clean-up and replay use. */
export interface Bucket {
  delete(keys: string | string[]): Promise<void>;
  head(key: string): Promise<{ size: number } | null>;
  get(
    key: string,
    options?: { range?: { offset: number; length: number } }
  ): Promise<{ body: ReadableStream; size: number } | null>;
}

export interface Deps {
  fetch: typeof fetch;
  now?: () => number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IDENTITY = /^[0-9a-f]{18}$/;
const ROLES = new Set<LiveRole>(['coach', 'cohost', 'learner', 'observer']);

const reply = (status: number, body: unknown = null): Response =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer'
    }
  });

/** Calls a database function as the person; the database's messages hold no names. */
async function rpc<T>(
  env: Env,
  deps: Deps,
  session: string,
  name: string,
  args: object
): Promise<{ ok: true; body: T } | { ok: false; status: number; message: string }> {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      authorization: `Bearer ${session}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    return { ok: false, status: 502, message: 'database error' };
  }
  if (!res.ok) {
    const message = String((body as { message?: unknown } | null)?.message ?? 'database error');
    return { ok: false, status: res.status === 401 ? 401 : 403, message };
  }
  return { ok: true, body: body as T };
}

/** Asks the media server to do something to one room (Twirp API); false when it couldn't. */
async function roomService(
  env: Env,
  deps: Deps,
  method: 'RemoveParticipant' | 'DeleteRoom' | 'UpdateParticipant',
  room: string,
  args: object
): Promise<boolean> {
  try {
    const token = await adminToken({
      apiKey: env.LIVEKIT_API_KEY,
      apiSecret: env.LIVEKIT_API_SECRET,
      room,
      now: (deps.now ?? Date.now)()
    });
    const base = env.LIVEKIT_URL.replace(/^ws/, 'http').replace(/\/+$/, '');
    const res = await deps.fetch(`${base}/twirp/livekit.RoomService/${method}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ room, ...args })
    });
    // Not found: they had already gone, or the room was already closed.
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

interface Joined {
  identity: string;
  role: LiveRole;
  status: 'waiting' | 'admitted';
  room: string;
  name: string | null;
  view_choice: boolean;
  adaptive: boolean;
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (path.startsWith('/live/api/replay/')) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return reply(405);
    return replayFile(request, path.slice('/live/api/replay/'.length), env, deps);
  }
  if (request.method !== 'POST') return reply(405);
  if (path === '/live/api/replay') return replayList(request, env, deps);
  const paths = ['/live/api/join', '/live/api/remove', '/live/api/end', '/live/api/mic'];
  const more = ['/live/api/uncohost', '/live/api/cam', '/live/api/uncam', '/live/api/record'];
  if (path === '/live/api/media-events') return mediaEvent(request, env, deps);
  if (![...paths, ...more].includes(path)) return reply(404);
  if (Number(request.headers.get('content-length') ?? 0) > 1024) return reply(413);
  let input: {
    session?: unknown;
    identity?: unknown;
    on?: unknown;
    user?: unknown;
    code?: unknown;
    camera?: unknown;
  };
  try {
    input = (await request.json()) as typeof input;
  } catch {
    return reply(400);
  }
  if (path === '/live/api/cam') return phoneCamera(input.code, env, deps);
  const session = /^Bearer (\S{20,4096})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!session) return reply(401, { message: 'Sign in first' });
  const id = typeof input.session === 'string' && UUID.test(input.session) ? input.session : null;
  if (!id) return reply(400);

  if (path === '/live/api/join') {
    const r = await rpc<Joined[]>(env, deps, session, 'live_join', { p_session: id });
    if (!r.ok) return reply(r.status, { message: r.message });
    const me = r.body[0];
    if (!me || !IDENTITY.test(me.identity) || !ROLES.has(me.role)) return reply(502);
    if (me.status !== 'admitted') return reply(200, { status: 'waiting', role: me.role });
    // A learner whose mic the host allowed keeps it after a reload (the database says so).
    let mic = false;
    if (me.role === 'learner') {
      const m = await rpc<boolean>(env, deps, session, 'live_my_mic', { p_session: id });
      mic = m.ok && m.body === true;
    }
    const token = await joinToken({
      apiKey: env.LIVEKIT_API_KEY,
      apiSecret: env.LIVEKIT_API_SECRET,
      identity: me.identity,
      name: me.name ?? '',
      role: me.role,
      room: me.room,
      mic,
      now: (deps.now ?? Date.now)()
    });
    return reply(200, {
      status: 'admitted',
      role: me.role,
      identity: me.identity,
      url: env.LIVEKIT_URL,
      token,
      viewChoice: me.view_choice,
      adaptive: me.adaptive,
      mic
    });
  }

  if (path === '/live/api/mic') {
    const one = typeof input.identity === 'string' && IDENTITY.test(input.identity);
    if (!(one || input.identity === null) || typeof input.on !== 'boolean') return reply(400);
    const r = await rpc<{ room: string; identities: string[] }[]>(env, deps, session, 'live_mic', {
      p_session: id,
      p_identity: one ? input.identity : null,
      p_on: input.on
    });
    if (!r.ok) return reply(r.status, { message: r.message });
    const row = r.body[0];
    if (!row) return reply(502);
    // The database already records it; the media server changes what each learner may send. A
    // learner never gets a camera, data or the right to change their own details.
    const permission = {
      canSubscribe: true,
      canPublish: input.on,
      canPublishData: false,
      canPublishSources: input.on ? ['MICROPHONE'] : [],
      canUpdateMetadata: false
    };
    const results = await Promise.all(
      row.identities
        .filter((i) => IDENTITY.test(i))
        .map((identity) =>
          roomService(env, deps, 'UpdateParticipant', row.room, { identity, permission })
        )
    );
    return reply(200, { media: results.every(Boolean), changed: row.identities.length });
  }

  if (path === '/live/api/record') {
    if (typeof input.on !== 'boolean') return reply(400);
    const r = await rpc<boolean>(env, deps, session, 'live_record', {
      p_session: id,
      p_on: input.on
    });
    if (!r.ok) return reply(r.status, { message: r.message });
    const media = input.on ? await recordNow(env, deps, id, null) : await stopFiles(env, deps, id);
    return reply(200, { recording: input.on, media });
  }

  if (path === '/live/api/uncam') {
    const camera = input.camera;
    if (typeof camera !== 'number' || !Number.isSafeInteger(camera) || camera < 1) {
      return reply(400);
    }
    const r = await rpc<{ room: string; identity: string | null }[]>(
      env,
      deps,
      session,
      'live_cam_remove',
      { p_session: id, p_id: camera }
    );
    if (!r.ok) return reply(r.status, { message: r.message });
    const row = r.body[0];
    if (!row) return reply(502);
    if (!row.identity || !IDENTITY.test(row.identity)) return reply(200, { media: true });
    const media = await roomService(env, deps, 'RemoveParticipant', row.room, {
      identity: row.identity
    });
    return reply(200, { media });
  }

  if (path === '/live/api/uncohost') {
    if (typeof input.user !== 'string' || !UUID.test(input.user)) return reply(400);
    const r = await rpc<{ room: string; identity: string | null }[]>(
      env,
      deps,
      session,
      'live_cohost_remove',
      { p_session: id, p_user: input.user }
    );
    if (!r.ok) return reply(r.status, { message: r.message });
    const row = r.body[0];
    if (!row) return reply(502);
    // Not in the room (never joined, or already left): nothing to end on the media server.
    if (!row.identity || !IDENTITY.test(row.identity)) return reply(200, { media: true });
    const media = await roomService(env, deps, 'RemoveParticipant', row.room, {
      identity: row.identity
    });
    return reply(200, { media });
  }

  if (path === '/live/api/remove') {
    const who = typeof input.identity === 'string' && IDENTITY.test(input.identity);
    if (!who) return reply(400);
    const identity = input.identity as string;
    const r = await rpc<string>(env, deps, session, 'live_remove', {
      p_session: id,
      p_identity: identity
    });
    if (!r.ok) return reply(r.status, { message: r.message });
    // The database already keeps them out; the media server ends the connection they have.
    const media = await roomService(env, deps, 'RemoveParticipant', r.body, { identity });
    return reply(200, { media });
  }

  const r = await rpc<string>(env, deps, session, 'live_control', {
    p_session: id,
    p_action: 'end'
  });
  if (!r.ok) return reply(r.status, { message: r.message });
  // Ending the session stopped its recording in the database; its egresses stop with the room.
  await stopFiles(env, deps, id);
  const media = await roomService(env, deps, 'DeleteRoom', r.body, {});
  return reply(200, { media });
}

/**
 * A phone camera hands over its code (FR-6). It has no account, so the database is asked as
 * anon; the code works once, for 5 minutes, and the token can only send video into this room.
 */
async function phoneCamera(code: unknown, env: Env, deps: Deps): Promise<Response> {
  if (typeof code !== 'string' || !/^[0-9a-f]{64}$/.test(code)) return reply(400);
  const r = await rpc<
    { room: string; identity: string; name: string; view_choice: boolean; adaptive: boolean }[]
  >(env, deps, env.SUPABASE_ANON_KEY, 'live_cam_claim', { p_code: code });
  if (!r.ok) return reply(r.status, { message: r.message });
  const cam = r.body[0];
  if (!cam || !IDENTITY.test(cam.identity)) return reply(502);
  const token = await joinToken({
    apiKey: env.LIVEKIT_API_KEY,
    apiSecret: env.LIVEKIT_API_SECRET,
    identity: cam.identity,
    name: cam.name,
    role: 'phone',
    room: cam.room,
    now: (deps.now ?? Date.now)()
  });
  return reply(200, {
    url: env.LIVEKIT_URL,
    token,
    name: cam.name,
    viewChoice: cam.view_choice,
    adaptive: cam.adaptive
  });
}

/** Calls a database function as the service (recording's files and webhooks only). */
async function rpcService<T>(env: Env, deps: Deps, name: string, args: object): Promise<T | null> {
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
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Calls the media server's API (Twirp) with a one-minute token; null when it couldn't. */
async function media<T>(
  env: Env,
  deps: Deps,
  service: 'RoomService' | 'Egress',
  method: string,
  room: string,
  body: object
): Promise<T | null> {
  try {
    const opts = {
      apiKey: env.LIVEKIT_API_KEY,
      apiSecret: env.LIVEKIT_API_SECRET,
      room,
      now: (deps.now ?? Date.now)()
    };
    const token = service === 'Egress' ? await recordToken(opts) : await adminToken(opts);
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

interface Plan {
  session_id: string;
  room: string;
  recording_id: string;
  sources: RecordingSource[];
  tracks: string[];
  audio_screen: boolean;
}

/**
 * Starts the egress of every recorded track not yet being recorded (FR-26): the database names
 * the sources, `egressPlan` checks the room's tracks again, and each file is recorded. An egress
 * the database doesn't take (another request got there first) is stopped at once. True when
 * there was nothing to do or everything started.
 */
async function recordNow(
  env: Env,
  deps: Deps,
  session: string | null,
  room: string | null
): Promise<boolean> {
  if (!env.SUPABASE_SERVICE_KEY) return false;
  const plans = await rpcService<Plan[]>(env, deps, 'live_recording_plan', {
    p_session: session,
    p_room: room
  });
  if (!plans) return false;
  const plan = plans[0];
  if (!plan) return true;
  const listed = await media<{ participants?: MediaParticipant[] }>(
    env,
    deps,
    'RoomService',
    'ListParticipants',
    plan.room,
    { room: plan.room }
  );
  if (!listed) return false;
  const todo = egressPlan(plan.recording_id, roomTracks(listed.participants ?? []), plan.sources, {
    tracks: new Set(plan.tracks),
    audioScreen: plan.audio_screen
  });
  let ok = true;
  for (const r of todo) {
    const call = egressCall(plan.room, r);
    const started = await media<{ egress_id?: string; egressId?: string }>(
      env,
      deps,
      'Egress',
      call.method,
      plan.room,
      call.body
    );
    const egress = started?.egress_id ?? started?.egressId;
    if (!egress || !/^EG_[A-Za-z0-9]{1,40}$/.test(egress)) {
      ok = false;
      continue;
    }
    const kept = await rpcService<boolean>(env, deps, 'live_recording_file_add', {
      p_recording: plan.recording_id,
      p_egress: egress,
      p_version: r.version,
      p_track: r.version === 'full' ? r.track.sid : null,
      p_source: r.version === 'full' ? r.track.source : 'audio_screen',
      p_key: r.key
    });
    if (kept !== true) {
      await media(env, deps, 'Egress', 'StopEgress', plan.room, { egress_id: egress });
      if (kept === null) ok = false;
    }
  }
  return ok;
}

/** Stops the egresses of a session's stopped recording. */
async function stopFiles(env: Env, deps: Deps, session: string): Promise<boolean> {
  if (!env.SUPABASE_SERVICE_KEY) return false;
  const egresses = await rpcService<string[]>(env, deps, 'live_recording_files_stop', {
    p_session: session
  });
  if (!egresses) return false;
  // An egress that already ended (the room closed) refuses to stop; its webhook closes the file.
  await Promise.all(
    egresses
      .filter((e) => typeof e === 'string' && /^EG_[A-Za-z0-9]{1,40}$/.test(e))
      .map((egress_id) => media(env, deps, 'Egress', 'StopEgress', '', { egress_id }))
  );
  return true;
}

/**
 * The media server's webhooks (LS-REC2a). Only signed ones are read: a new track or person while
 * recording starts what isn't recorded yet (the coach shares the screen, a phone camera joins);
 * an ended egress closes its file. Nothing else is acted on, and nothing is logged.
 */
async function mediaEvent(request: Request, env: Env, deps: Deps): Promise<Response> {
  if (Number(request.headers.get('content-length') ?? 0) > 65536) return reply(413);
  const body = await request.text();
  if (body.length > 65536) return reply(413);
  const signed = await verifyWebhook({
    body,
    authorization: request.headers.get('authorization'),
    apiKey: env.LIVEKIT_API_KEY,
    apiSecret: env.LIVEKIT_API_SECRET,
    now: (deps.now ?? Date.now)()
  });
  if (!signed) return reply(401);
  let event: {
    event?: unknown;
    room?: { name?: unknown };
    egressInfo?: EgressInfo;
  };
  try {
    event = JSON.parse(body) as typeof event;
  } catch {
    return reply(400);
  }
  if (event.event === 'track_published' || event.event === 'participant_joined') {
    const room = event.room?.name;
    if (typeof room !== 'string' || !/^[0-9a-f]{32}$/.test(room)) return reply(200);
    await recordNow(env, deps, null, room);
    return reply(200);
  }
  if (event.event === 'egress_ended') {
    const egress = event.egressInfo?.egressId;
    if (typeof egress !== 'string' || !/^EG_[A-Za-z0-9]{1,40}$/.test(egress)) return reply(200);
    const status = event.egressInfo?.status;
    const ok = status === 'EGRESS_COMPLETE' || status === 3;
    await rpcService(env, deps, 'live_recording_file_ended', { p_egress: egress, p_ok: ok });
    // LS-REC4b2a (FR-32): the file's size, when the webhook says it; else the clean-up measures it.
    const bytes = ok ? egressBytes(event.egressInfo) : null;
    if (bytes !== null) {
      await rpcService(env, deps, 'live_recording_file_size', { p_egress: egress, p_bytes: bytes });
    }
  }
  return reply(200);
}

interface EgressInfo {
  egressId?: unknown;
  status?: unknown;
  /** Track egress: one file. */
  file?: { size?: unknown };
  /** Track composite egress: its file outputs. */
  fileResults?: { size?: unknown }[];
}

/** A whole number of bytes from the media server (int64 comes as a string), or null. */
function sizeOf(v: unknown): number | null {
  const n = typeof v === 'string' && /^\d{1,15}$/.test(v) ? Number(v) : v;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
}

/** An ended egress's file size, from its file results or its single file; null when not given. */
export function egressBytes(info: EgressInfo | undefined): number | null {
  if (!info) return null;
  const results = Array.isArray(info.fileResults) ? info.fileResults : [];
  if (results.length > 0) {
    let total = 0;
    for (const r of results) {
      const n = sizeOf(r?.size);
      if (n === null) return null;
      total += n;
    }
    return total > 0 ? total : null;
  }
  const n = sizeOf(info.file?.size);
  return n !== null && n > 0 ? n : null;
}

/**
 * The hourly size pass (LS-REC4b2a, FR-32): finished files the webhook gave no size for are
 * measured in the recordings bucket, so the capacity view's recording storage is right. Returns
 * how many files were measured.
 */
export async function measureFiles(env: Env, deps: Deps): Promise<number> {
  if (!env.SUPABASE_SERVICE_KEY || !env.RECORDINGS) return 0;
  const files = await rpcService<{ egress_id: string; key: string }[]>(
    env,
    deps,
    'live_recording_files_unsized',
    { p_limit: 200 }
  );
  let measured = 0;
  for (const f of files ?? []) {
    if (!/^EG_[A-Za-z0-9]{1,40}$/.test(f.egress_id) || !RECORDING_KEY.test(f.key)) continue;
    let size: number | null;
    try {
      size = (await env.RECORDINGS.head(f.key))?.size ?? null;
    } catch {
      break;
    }
    // A file the bucket doesn't have counts as 0 bytes kept.
    await rpcService(env, deps, 'live_recording_file_size', {
      p_egress: f.egress_id,
      p_bytes: size ?? 0
    });
    measured += 1;
  }
  return measured;
}

const RECORDING_KEY = /^live-recordings\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,60}\.(webm|ogg|mp4)$/;

/**
 * The hourly clean-up (LS-REC2b, FR-29): copies past their time are deleted, then the files of
 * recordings with no copy left are removed from the bucket. A key the bucket refused goes back
 * on the queue for the next hour. Returns how many files were removed.
 */
export async function cleanUp(env: Env, deps: Deps): Promise<number> {
  if (!env.SUPABASE_SERVICE_KEY) return 0;
  await rpcService(env, deps, 'live_recordings_purge', {});
  if (!env.RECORDINGS) return 0;
  let removed = 0;
  for (let round = 0; round < 10; round++) {
    const taken = await rpcService<(string | { live_recording_storage_take: string })[]>(
      env,
      deps,
      'live_recording_storage_take',
      { p_limit: 500 }
    );
    if (!taken?.length) break;
    const keys = taken
      .map((r) => (typeof r === 'string' ? r : r.live_recording_storage_take))
      .filter((k) => typeof k === 'string' && RECORDING_KEY.test(k));
    try {
      if (keys.length) await env.RECORDINGS.delete(keys);
      removed += keys.length;
    } catch {
      await rpcService(env, deps, 'live_recording_storage_requeue', { p_keys: keys });
      break;
    }
    if (taken.length < 500) break;
  }
  return removed;
}

const USES = new Set(['safeguarding', 'organisation', 'platform']);

interface PlayFile {
  file_id: number;
  version: 'full' | 'audio_screen';
  source: RecordingSource | 'audio_screen';
  key: string;
}

/**
 * The replay list (FR-28, FR-32; LS-REC4b1): the database checks who may play the copy and
 * writes the audit log (`live_recording_play`, migration 0505); each finished file becomes a
 * replay link signed here. Keys never leave the Worker in the clear except inside a signed link.
 */
async function replayList(request: Request, env: Env, deps: Deps): Promise<Response> {
  if (Number(request.headers.get('content-length') ?? 0) > 1024) return reply(413);
  const session = /^Bearer (\S{20,4096})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!session) return reply(401, { message: 'Sign in first' });
  let input: { recording?: unknown; use?: unknown; why?: unknown };
  try {
    input = (await request.json()) as typeof input;
  } catch {
    return reply(400);
  }
  const recording =
    typeof input.recording === 'string' && UUID.test(input.recording) ? input.recording : null;
  const use = typeof input.use === 'string' && USES.has(input.use) ? input.use : null;
  const why = typeof input.why === 'string' ? input.why.slice(0, 500) : null;
  if (!recording || !use || (input.why != null && typeof input.why !== 'string')) {
    return reply(400);
  }
  if (!env.RECORDINGS) return reply(503, { message: 'Replays are not set up' });
  const files = await rpc<PlayFile[]>(env, deps, session, 'live_recording_play', {
    p_recording: recording,
    p_use: use,
    p_why: why
  });
  if (!files.ok) return reply(files.status, { message: files.message });
  const timeline = await rpc<unknown[]>(env, deps, session, 'live_recording_timeline', {
    p_recording: recording,
    p_use: use
  });
  if (!timeline.ok) return reply(timeline.status, { message: timeline.message });
  const now = (deps.now ?? Date.now)();
  const out = [];
  for (const f of files.body) {
    try {
      const link = await signReplay({ key: f.key, secret: env.LIVEKIT_API_SECRET, now });
      out.push({ version: f.version, source: f.source, url: `/live/api/replay/${link}` });
    } catch {
      // Not a recording file's key: never offered.
    }
  }
  return reply(200, { files: out, timeline: timeline.body });
}

/** One replay link's file, from our own domain, with a single byte range (FR-32). */
async function replayFile(request: Request, link: string, env: Env, deps: Deps): Promise<Response> {
  const bucket = env.RECORDINGS;
  if (!bucket) return reply(404);
  const key = await readReplay({
    link,
    secret: env.LIVEKIT_API_SECRET,
    now: (deps.now ?? Date.now)()
  });
  if (!key) return reply(403, { message: 'This replay link has ended' });
  const head = await bucket.head(key);
  if (!head) return reply(404);
  const range = byteRange(request.headers.get('range'), head.size);
  const headers = new Headers({
    'content-type': replayType(key),
    'accept-ranges': 'bytes',
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-disposition': 'inline'
  });
  if (range === 'bad') {
    headers.set('content-range', `bytes */${head.size}`);
    return new Response(null, { status: 416, headers });
  }
  if (request.method === 'HEAD') {
    headers.set('content-length', String(head.size));
    return new Response(null, { status: 200, headers });
  }
  const object = await bucket.get(key, range ? { range } : undefined);
  if (!object) return reply(404);
  if (range) {
    headers.set(
      'content-range',
      `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`
    );
    headers.set('content-length', String(range.length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set('content-length', String(head.size));
  return new Response(object.body, { status: 200, headers });
}
