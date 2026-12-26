// Replay links for live session recordings (live sessions spec §4b, FR-28, FR-32; LS-REC4b1).
// The database says who may play a recording and which files it has (`live_recording_play`,
// migration 0503, audited); the session service then signs each file's key into a link on
// /live/api/replay/<link>, so a <video> or <audio> element can play it from our own domain with
// no sign-in header. A link names one file, ends after a few hours and can't be changed: it is
// signed with HMAC-SHA256 under the media server's secret, with its own prefix so it can never be
// taken for one of the media server's tokens.

/** How long a replay link works: long enough to watch a session, short enough not to be shared. */
export const REPLAY_SECONDS = 3 * 60 * 60;

/** Only recording files: `live-recordings/<recording id>/<file>`. */
export const REPLAY_KEY =
  /^live-recordings\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9_-]{1,60}\.(webm|ogg|mp4)$/;

const PREFIX = 'rfa-replay.';

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromB64url = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

async function hmac(secret: string) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/** A replay link's last part for one file key. */
export async function signReplay(opts: {
  key: string;
  secret: string;
  now?: number;
}): Promise<string> {
  if (!REPLAY_KEY.test(opts.key)) throw new Error('not a recording file');
  const exp = Math.floor((opts.now ?? Date.now()) / 1000) + REPLAY_SECONDS;
  const body = b64url(new TextEncoder().encode(JSON.stringify({ k: opts.key, e: exp })));
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      'HMAC',
      await hmac(opts.secret),
      new TextEncoder().encode(PREFIX + body)
    )
  );
  return `${body}.${b64url(sig)}`;
}

/** The file key a replay link names, or null when it is changed, expired or not ours. */
export async function readReplay(opts: {
  link: string;
  secret: string;
  now?: number;
}): Promise<string | null> {
  const parts = opts.link.split('.');
  if (parts.length !== 2 || opts.link.length > 600) return null;
  const [body, sig] = parts as [string, string];
  try {
    const ok = await crypto.subtle.verify(
      'HMAC',
      await hmac(opts.secret),
      fromB64url(sig),
      new TextEncoder().encode(PREFIX + body)
    );
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(body))) as {
      k?: unknown;
      e?: unknown;
    };
    const now = Math.floor((opts.now ?? Date.now()) / 1000);
    if (typeof claims.e !== 'number' || claims.e < now) return null;
    if (typeof claims.k !== 'string' || !REPLAY_KEY.test(claims.k)) return null;
    return claims.k;
  } catch {
    return null;
  }
}

/** The content type a recording file is served with. */
export function replayType(key: string): string {
  if (key.endsWith('.mp4')) return 'video/mp4';
  if (key.endsWith('.ogg')) return 'audio/ogg';
  return 'video/webm';
}

/**
 * A Range header's single byte range for a file of `size` bytes; null for the whole file, and
 * 'bad' when it can't be served (several ranges, or past the end).
 */
export function byteRange(
  header: string | null,
  size: number
): { offset: number; length: number } | null | 'bad' {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return 'bad';
  const [, a, b] = m as unknown as [string, string, string];
  if (a === '' && b === '') return 'bad';
  if (a === '') {
    const n = Math.min(Number(b), size);
    if (n <= 0) return 'bad';
    return { offset: size - n, length: n };
  }
  const start = Number(a);
  const end = b === '' ? size - 1 : Math.min(Number(b), size - 1);
  if (start >= size || end < start) return 'bad';
  return { offset: start, length: end - start + 1 };
}
