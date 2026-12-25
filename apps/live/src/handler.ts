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
//   POST /live/api/record  {session, on}       start or stop recording, and the media server's
//   POST /live/api/hook                        webhook (recording.ts, LS-REC2a)
// Waiting learners get no token at all, so they receive nothing until they are admitted.
import { adminToken, joinToken, type LiveRole } from '../../../packages/live/src/token';
import { hook, type RecordingsBucket, stopEgress, syncEgress } from './recording';

export interface Env {
  SUPABASE_URL: string;
  /** The public key, to ask the database as the person. */
  SUPABASE_ANON_KEY: string;
  /** The media server's address for browsers (wss://…) and its API key and secret. */
  LIVEKIT_URL: string;
  LIVEKIT_API_KEY: string;
  LIVEKIT_API_SECRET: string;
  /**
   * Recording (LS-REC2a): the service key for the egress's database functions, the S3 interface
   * of our recordings bucket the media server writes to, and the bucket itself (to delete files).
   * Without them nothing is recorded.
   */
  SUPABASE_SERVICE_KEY?: string;
  RECORDING_S3_ENDPOINT?: string;
  RECORDING_S3_BUCKET?: string;
  RECORDING_S3_KEY?: string;
  RECORDING_S3_SECRET?: string;
  RECORDINGS?: RecordingsBucket;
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
  if (request.method !== 'POST') return reply(405);
  const paths = ['/live/api/join', '/live/api/remove', '/live/api/end', '/live/api/mic'];
  const more = ['/live/api/uncohost', '/live/api/cam', '/live/api/uncam', '/live/api/record'];
  if (path === '/live/api/hook') return hook(request, env, deps);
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
    // The database has started or stopped it (and shows the notice); the egress follows.
    const media = input.on
      ? await syncEgress(env, deps, { session: id })
      : await stopEgress(env, deps, id);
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
