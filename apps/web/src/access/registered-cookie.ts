// The "registered" cookie (access and profile AP-5, ADR-0032; AP-a3b). After a sign-in the server
// has checked, the phone keeps rfa_reg: an expiry and an HMAC signature of it, made with a key only
// the server holds. It says nothing about the person (no user, learner, organisation or role), so
// the library pages' check can let a registered phone through without knowing who it is.
// Shared by the /db/ proxy, which sets, renews and clears it, and the library check.

export const REG_COOKIE = 'rfa_reg';
/** How long the cookie lasts after the last signed-in call (renewed at most once a day). */
export const REG_SECONDS = 14 * 24 * 3600;
const RENEW_AFTER = 24 * 3600;
/** A key shorter than this counts as not set: the cookie is then never made, and never trusted. */
export const REG_KEY_MIN = 32;

const enc = new TextEncoder();

const b64url = (bytes: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

async function sign(key: string, exp: number): Promise<string> {
  const k = await crypto.subtle.importKey(
    'raw',
    enc.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return b64url(await crypto.subtle.sign('HMAC', k, enc.encode(`registered.${exp}`)));
}

export const keySet = (key: string | undefined): key is string =>
  typeof key === 'string' && key.length >= REG_KEY_MIN;

/** A fresh value lasting `seconds` (at most REG_SECONDS). */
export async function regValue(
  key: string,
  nowSec: number,
  seconds: number = REG_SECONDS
): Promise<{ value: string; maxAge: number }> {
  const maxAge = Math.max(1, Math.min(REG_SECONDS, Math.floor(seconds)));
  const exp = Math.floor(nowSec) + maxAge;
  return { value: `${exp}.${await sign(key, exp)}`, maxAge };
}

/** The value's expiry when it is ours, unexpired and not too far ahead; otherwise null. */
export async function regExpiry(
  key: string | undefined,
  value: string | null,
  nowSec: number
): Promise<number | null> {
  if (!keySet(key) || !value) return null;
  const m = /^(\d{1,12})\.([\w-]{43})$/.exec(value);
  if (!m) return null;
  const exp = Number(m[1]);
  if (exp <= nowSec || exp > nowSec + REG_SECONDS + 60) return null;
  const want = await sign(key, exp);
  // Same length always (43); compare every character so the time doesn't tell how much matched.
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ (m[2] ?? '').charCodeAt(i);
  return diff === 0 ? exp : null;
}

/** Is it time to renew this cookie (missing, not ours, or set more than a day ago)? */
export const renewDue = (exp: number | null, nowSec: number): boolean =>
  exp === null || exp - nowSec < REG_SECONDS - RENEW_AFTER;

const ATTRS = 'Path=/; HttpOnly; Secure; SameSite=Lax';
export const setRegCookie = (value: string, maxAge: number): string =>
  `${REG_COOKIE}=${value}; Max-Age=${maxAge}; ${ATTRS}`;
export const CLEAR_REG_COOKIE = `${REG_COOKIE}=; Max-Age=0; ${ATTRS}`;

/** One cookie's value from a Cookie header, or null. */
export function cookieValue(header: string | null, name: string = REG_COOKIE): string | null {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

/**
 * Does this Authorization header carry a signed-in person's token (adult or learner) rather than
 * the public key? Only read, not checked: the database checks the token, and the proxy trusts it
 * only when the database answered the call.
 */
export function signedInBearer(auth: string | null, anonKey: string, nowSec: number): boolean {
  const t = /^Bearer (\S+)$/.exec(auth ?? '')?.[1];
  if (!t || t === anonKey) return false;
  try {
    const part = t.split('.')[1] ?? '';
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const p = JSON.parse(json) as { role?: unknown; exp?: unknown };
    return p.role === 'authenticated' && typeof p.exp === 'number' && p.exp > nowSec;
  } catch {
    return false;
  }
}

/** The evaluation pass call (AP-10): a pass opened counts as registered until it ends. */
export const PASS_CALL = 'rest/v1/rpc/open_evaluation_pass';

/**
 * The cookie to set on this answer, if any (ADR-0032): renewed (at most once a day) when the
 * database answered a signed-in person's call; for an evaluation pass, set until the pass ends,
 * or taken away when the database refused the pass.
 */
export async function registeredCookie(opts: {
  key: string | undefined;
  anonKey: string;
  target: string;
  request: Request;
  status: number;
  /** The answer's body, read only for the evaluation pass call. */
  body: () => Promise<string>;
  nowSec: number;
}): Promise<string | null> {
  const { key, target, request, status, nowSec } = opts;
  if (!keySet(key) || status < 200 || status > 299) return null;
  const kept = await regExpiry(key, cookieValue(request.headers.get('cookie')), nowSec);
  if (target === PASS_CALL) {
    let row: { expires_at?: unknown } | undefined;
    try {
      const rows = JSON.parse(await opts.body()) as unknown;
      row = Array.isArray(rows) ? (rows[0] as typeof row) : undefined;
    } catch {
      return null;
    }
    if (!row) return kept === null ? null : CLEAR_REG_COOKIE;
    const ends = Date.parse(String(row.expires_at ?? '')) / 1000;
    if (!Number.isFinite(ends) || ends <= nowSec) return null;
    const { value, maxAge } = await regValue(key, nowSec, ends - nowSec);
    return setRegCookie(value, maxAge);
  }
  if (!target.startsWith('rest/v1/')) return null;
  if (!signedInBearer(request.headers.get('authorization'), opts.anonKey, nowSec)) return null;
  if (!renewDue(kept, nowSec)) return null;
  const { value, maxAge } = await regValue(key, nowSec);
  return setRegCookie(value, maxAge);
}
