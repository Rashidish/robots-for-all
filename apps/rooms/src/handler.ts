// The rooms service (build together spec §5, ADR-0024), on our own hostname at /rooms/.
//   POST /rooms/ticket  {kind, circle, room?} or {qr}, with the person's own session (a learner's
//        or an adult's). The database (room_join) checks the switches and that the person is in
//        the circle, and opens a room when none is given. The reply is the room, its circle and
//        a 60-second ticket.
//   POST /rooms/qr      {kind, circle, room}, same session: a room QR code that lasts 10 minutes
//        (BT-2). Scanning it still goes through /rooms/ticket, so only the circle can join.
//   GET  /rooms/ws/<room>?ticket=…  the WebSocket into the room's Durable Object.
//   POST /rooms/listen  {room}, with a parent's own session (BT-25, BT-D3): the database
//        (room_voice_listen) says which of their children belong to the room's group; the room
//        lets them listen, muted, while one of those children is in it. The reply is a
//        subscribe-only media server token, or why not.
// Browsers can't send headers with a WebSocket, so the session is checked when the ticket is made
// and the ticket (signed with ROOM_KEY) carries who it is for.

export interface Env {
  SUPABASE_URL: string;
  /** The public key, to ask the database as the person. */
  SUPABASE_ANON_KEY: string;
  /** Closes rooms in room_log (counts and times only). */
  SUPABASE_SERVICE_KEY: string;
  /** Signs tickets and room QR codes (a long random secret, `wrangler secret put ROOM_KEY`). */
  ROOM_KEY: string;
  ROOMS: RoomNamespace;
  /** The live sessions media server, for Build together voice (BT-B); unset: no voice. */
  LIVEKIT_URL?: string;
  LIVEKIT_API_KEY?: string;
  LIVEKIT_API_SECRET?: string;
}

export interface RoomNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

export interface Deps {
  fetch: typeof fetch;
  now?: () => number;
}

export interface Ticket {
  room: string;
  circleKind: 'class' | 'team' | 'staff';
  circle: string;
  id: string;
  kind: 'learner' | 'adult';
  name: string;
  avatar: string;
  guardianOf: string[];
  /** The class's room limits (modules MOD-f3b); older tickets have none. */
  maxPeople?: number | null;
  maxLearners?: number | null;
  /** How long the room stays open, in minutes (MOD-g4a); older tickets have none. */
  maxMinutes?: number | null;
  /** Picture messages and passing the driving (MOD-g4u, MOD-g4v); older tickets have none (on). */
  pictures?: boolean | null;
  swap?: boolean | null;
  /** Seconds since 1970. */
  exp: number;
}

interface QrCode {
  room: string;
  circleKind: string;
  circle: string;
  exp: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KINDS = new Set(['class', 'team', 'staff']);
export const TICKET_SECONDS = 60;
export const QR_SECONDS = 600;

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

const b64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromB64url = (text: string): Uint8Array =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function hmac(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return b64url(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))
  );
}

/** Compares two strings in time that doesn't depend on where they differ. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** A signed token: what, then its signature. The purpose is signed too, so a QR isn't a ticket. */
export async function sign(secret: string, purpose: string, value: object): Promise<string> {
  const body = b64url(new TextEncoder().encode(JSON.stringify(value)));
  return `${body}.${await hmac(secret, `${purpose}.${body}`)}`;
}

/** The token's value if the signature is right and it hasn't expired; null otherwise. */
export async function verify<T extends { exp: number }>(
  secret: string,
  purpose: string,
  token: string,
  nowSeconds: number
): Promise<T | null> {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined || token.length > 4096) return null;
  if (!same(await hmac(secret, `${purpose}.${body}`), signature)) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(fromB64url(body))) as T;
    return typeof value.exp === 'number' && value.exp > nowSeconds ? value : null;
  } catch {
    return null;
  }
}

async function roomJoin(
  env: Env,
  deps: Deps,
  session: string,
  kind: string,
  circle: string,
  room: string | null
) {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/room_join`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      authorization: `Bearer ${session}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ p_kind: kind, p_circle: circle, p_room: room })
  });
  const text = await res.text();
  const body: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    // The database's messages are written for people and hold no names.
    const message = String((body as { message?: unknown } | null)?.message ?? 'database error');
    return { ok: false as const, status: res.status === 401 ? 401 : 403, message };
  }
  return {
    ok: true as const,
    body: body as {
      room: string;
      id: string;
      kind: 'learner' | 'adult';
      name: string;
      avatar: string;
      guardian_of: string[];
      max_people?: number | null;
      max_learners?: number | null;
      max_minutes?: number | null;
      pictures?: boolean | null;
      swap?: boolean | null;
    }
  };
}

/** Tells the database a room has closed: counts and times only. */
export async function roomClosed(
  env: Env,
  deps: Deps,
  room: string,
  stats: { peak: number; memberMinutes: number; reports: number }
): Promise<void> {
  await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/room_closed`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      p_room: room,
      p_peak: stats.peak,
      p_member_minutes: stats.memberMinutes,
      p_reports: stats.reports
    })
  });
}

/**
 * Is the room still allowed (BT-5, BT-22)? open is false when Build together was switched off for
 * the platform, the organisation or the class; off lists the learners whose parent switched it off.
 * null when the database can't be reached: the room carries on, and joins are still checked.
 */
export async function roomCheck(
  env: Env,
  deps: Deps,
  room: string,
  learners: string[]
): Promise<{ open: boolean; off: string[] } | null> {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/room_check`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ p_room: room, p_learners: learners })
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { open?: unknown; off?: unknown } | null;
  if (typeof body?.open !== 'boolean') return null;
  return {
    open: body.open,
    off: Array.isArray(body.off) ? body.off.filter((x): x is string => typeof x === 'string') : []
  };
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('content-length') ?? '0') > 8192) return null;
  try {
    const body: unknown = await request.json();
    return typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const nowSeconds = Math.floor((deps.now?.() ?? Date.now()) / 1000);

  const ws = /^\/rooms\/ws\/([0-9a-f-]{36})$/.exec(url.pathname);
  if (ws) {
    if (request.method !== 'GET' || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return reply(426);
    }
    const ticket = await verify<Ticket>(
      env.ROOM_KEY,
      'ticket',
      url.searchParams.get('ticket') ?? '',
      nowSeconds
    );
    if (!ticket || ticket.room !== ws[1]) return reply(403, { error: 'ticket' });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(ticket.room));
    const headers = new Headers(request.headers);
    headers.set('x-rooms-member', JSON.stringify(ticket));
    // Only this service asks a room to let a parent listen (POST, below).
    headers.delete('x-rooms-listen');
    return stub.fetch(new Request(request.url, { method: 'GET', headers }));
  }

  if (request.method !== 'POST') return reply(405);
  const session = /^Bearer (\S{20,4096})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!session) return reply(401);
  const body = await readJson(request);
  if (!body) return reply(400);

  if (url.pathname === '/rooms/ticket') {
    let kind = body['kind'];
    let circle = body['circle'];
    let room = body['room'] ?? null;
    if (typeof body['qr'] === 'string') {
      const qr = await verify<QrCode>(env.ROOM_KEY, 'qr', body['qr'], nowSeconds);
      if (!qr) return reply(403, { error: 'qr' });
      ({ circleKind: kind, circle, room } = qr);
    }
    if (
      typeof kind !== 'string' ||
      !KINDS.has(kind) ||
      typeof circle !== 'string' ||
      !UUID.test(circle)
    ) {
      return reply(400);
    }
    if (room !== null && (typeof room !== 'string' || !UUID.test(room))) return reply(400);
    const joined = await roomJoin(env, deps, session, kind, circle, room as string | null);
    if (!joined.ok) return reply(joined.status, { error: joined.message });
    const j = joined.body;
    const ticket: Ticket = {
      room: j.room,
      circleKind: kind as Ticket['circleKind'],
      circle,
      id: j.id,
      kind: j.kind,
      name: j.name,
      avatar: j.avatar,
      guardianOf: j.guardian_of,
      maxPeople: j.max_people ?? null,
      maxLearners: j.max_learners ?? null,
      maxMinutes: j.max_minutes ?? null,
      pictures: j.pictures ?? null,
      swap: j.swap ?? null,
      exp: nowSeconds + TICKET_SECONDS
    };
    // The circle too, so a phone that joined by QR code can ask for a new ticket when it reconnects.
    return reply(200, {
      room: j.room,
      kind,
      circle,
      ticket: await sign(env.ROOM_KEY, 'ticket', ticket)
    });
  }

  if (url.pathname === '/rooms/listen') {
    const room = body['room'];
    if (typeof room !== 'string' || !UUID.test(room)) return reply(400);
    const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/room_voice_listen`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        authorization: `Bearer ${session}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ p_room: room })
    });
    const text = await res.text();
    const who: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const message = String((who as { message?: unknown } | null)?.message ?? 'database error');
      return reply(res.status === 401 ? 401 : 403, { error: message });
    }
    const w = who as { user?: unknown; children?: unknown } | null;
    const children = Array.isArray(w?.children)
      ? w.children.filter((c): c is string => typeof c === 'string' && UUID.test(c))
      : [];
    if (typeof w?.user !== 'string' || children.length === 0)
      return reply(403, { error: 'listen' });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(room));
    return stub.fetch(
      new Request('https://rooms.internal/listen', {
        method: 'POST',
        headers: { 'x-rooms-listen': JSON.stringify({ user: w.user, children }) }
      })
    );
  }

  if (url.pathname === '/rooms/qr') {
    const { kind, circle, room } = body;
    if (
      typeof kind !== 'string' ||
      !KINDS.has(kind) ||
      typeof circle !== 'string' ||
      !UUID.test(circle) ||
      typeof room !== 'string' ||
      !UUID.test(room)
    ) {
      return reply(400);
    }
    // Only someone in the room's circle can show its QR code.
    const joined = await roomJoin(env, deps, session, kind, circle, room);
    if (!joined.ok) return reply(joined.status, { error: joined.message });
    const qr: QrCode = { room, circleKind: kind, circle, exp: nowSeconds + QR_SECONDS };
    return reply(200, { qr: await sign(env.ROOM_KEY, 'qr', qr), expires: qr.exp });
  }

  return reply(404);
}
