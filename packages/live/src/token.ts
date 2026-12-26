// Join tokens for the media server (ADR-0022, spec FR-4): a short-lived HS256 JWT in the shape
// LiveKit reads, signed with Web Crypto so the session service (a Worker) can issue them without a
// library. The permissions are set by role: learners and observers never publish, a phone camera
// publishes video only, and only the coach and co-host may send data (code changes, FR-11).

/** `talker`: Build together voice (build together spec BT-B): push to talk, microphone only. */
export type LiveRole = 'coach' | 'cohost' | 'learner' | 'observer' | 'phone' | 'talker';

export interface VideoGrant {
  room: string;
  roomJoin: true;
  canPublish: boolean;
  canSubscribe: boolean;
  canPublishData: boolean;
  /** Which sources it may publish (camera, microphone). */
  canPublishSources?: ('camera' | 'microphone')[];
  /** The host and co-hosts set their own attributes: the layout learners follow (FR-7). */
  canUpdateOwnMetadata?: boolean;
  hidden?: boolean;
}

/**
 * The grant for each role (FR-4, FR-6, FR-21). `mic` is true only for a learner whose mic the
 * host allowed (the database says so, LS-4a), so a reload keeps it; it never adds a camera.
 */
export function grantFor(role: LiveRole, room: string, mic = false): VideoGrant {
  switch (role) {
    case 'coach':
    case 'cohost':
      return {
        room,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
        canPublishSources: ['camera', 'microphone'],
        canUpdateOwnMetadata: true
      };
    case 'phone':
      return {
        room,
        roomJoin: true,
        canPublish: true,
        canSubscribe: false,
        canPublishData: false,
        canPublishSources: ['camera']
      };
    case 'talker':
      return {
        room,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
        canPublishData: false,
        canPublishSources: ['microphone']
      };
    case 'observer':
      return {
        room,
        roomJoin: true,
        canPublish: false,
        canSubscribe: true,
        canPublishData: false,
        hidden: true
      };
    default:
      // A learner's mic is off until the coach allows it: the session service updates the
      // learner's permission on the media server, and a new token carries it only while allowed.
      return mic
        ? {
            room,
            roomJoin: true,
            canPublish: true,
            canSubscribe: true,
            canPublishData: false,
            canPublishSources: ['microphone']
          }
        : { room, roomJoin: true, canPublish: false, canSubscribe: true, canPublishData: false };
  }
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const text = (s: string) => new TextEncoder().encode(s);

/**
 * A signed join token. `identity` is a random id from the session service, never a name;
 * `name` is the nickname shown to others. Lives `ttlSeconds` (default 10 minutes: enough to
 * join; a session keeps its connection after the token expires).
 */
export async function joinToken(opts: {
  apiKey: string;
  apiSecret: string;
  identity: string;
  name: string;
  role: LiveRole;
  room: string;
  /** A learner whose mic the host allowed. */
  mic?: boolean;
  now?: number;
  ttlSeconds?: number;
}): Promise<string> {
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  return signJwt(opts.apiSecret, {
    iss: opts.apiKey,
    sub: opts.identity,
    name: opts.name,
    nbf: now,
    exp: now + (opts.ttlSeconds ?? 600),
    video: grantFor(opts.role, opts.room, opts.role === 'learner' && opts.mic === true),
    metadata: JSON.stringify({ role: opts.role })
  });
}

/**
 * A one-minute token for the session service itself to manage one room on the media server
 * (remove a person, end the room). It never joins the room.
 */
export async function adminToken(opts: {
  apiKey: string;
  apiSecret: string;
  room: string;
  now?: number;
}): Promise<string> {
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  return signJwt(opts.apiSecret, {
    iss: opts.apiKey,
    sub: 'session-service',
    nbf: now,
    exp: now + 60,
    video: { room: opts.room, roomAdmin: true }
  });
}

/**
 * A one-minute token for the session service to start or stop a recording's egress (LS-REC2a).
 * It never joins a room; what is recorded is decided by `egressPlan` (egress.ts).
 */
export async function recordToken(opts: {
  apiKey: string;
  apiSecret: string;
  room: string;
  now?: number;
}): Promise<string> {
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  return signJwt(opts.apiSecret, {
    iss: opts.apiKey,
    sub: 'session-service',
    nbf: now,
    exp: now + 60,
    video: { room: opts.room, roomRecord: true }
  });
}

async function signJwt(secret: string, payload: object): Promise<string> {
  const header = { alg: 'HS256', typ: 'JWT' };
  const body = `${b64url(text(JSON.stringify(header)))}.${b64url(text(JSON.stringify(payload)))}`;
  const key = await crypto.subtle.importKey(
    'raw',
    text(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, text(body)));
  return `${body}.${b64url(sig)}`;
}
