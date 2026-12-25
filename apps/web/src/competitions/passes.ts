// Event passes (event builder EV-33 to EV-37, migration 0281): the codes a pass holder's phone
// shows and the check-in desk checks, without signal. A code holds only the pass's random ID:
//   rfa-pass:<pass id>.<window>.<mac>   changes every 10 seconds
//   rfa-pass:<pass id>.p.<mac>          the printed backup
//   rfa-desk:<competition id>.<window30>.<mac>   the desk screen's self check-in code
// mac = the first 12 bytes of HMAC-SHA256(secret, '<id>.<window or p>'), base64url. The database
// checks every code again when the desk's scans arrive.

export const PASS_STEP = 10;
export const DESK_STEP = 30;
/** How far a pass's window may be from the desk's clock, in seconds (phone clocks drift). */
export const PASS_SLACK = 60;

export interface EventPass {
  pass: string;
  competition: string;
  kind: 'team' | 'staff' | 'ticket';
  team: string | null;
  team_name: string | null;
  /** The team name has passed its check, so Read aloud may say it (EV-VA-c, migration 0462). */
  team_checked?: boolean | null;
  roles: string[] | null;
  /** A ticket pass's ticket type (event builder EV-39). */
  ticket?: string | null;
  /** A Follow ticket's pass: for following from home, never entry (EV-FO-b3c). */
  follow?: boolean;
  secret: string;
  title?: string;
  arrived?: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const b64urlToBytes = (s: string): Uint8Array => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, ''));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const bytesToB64url = (b: Uint8Array): string =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const keys = new Map<string, Promise<CryptoKey>>();
const keyFor = (secret: string): Promise<CryptoKey> => {
  let k = keys.get(secret);
  if (!k) {
    const raw = b64urlToBytes(secret);
    k = crypto.subtle.importKey(
      'raw',
      raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    keys.set(secret, k);
  }
  return k;
};

/** The 16-character mac of a code's text. */
export async function mac(secret: string, text: string): Promise<string> {
  const sig = await crypto.subtle.sign(
    'HMAC',
    await keyFor(secret),
    new TextEncoder().encode(text)
  );
  return bytesToB64url(new Uint8Array(sig).slice(0, 12));
}

export const windowAt = (ms: number, step = PASS_STEP) => Math.floor(ms / 1000 / step);

/** The code a pass shows now (or the printed one). */
export async function passCode(
  pass: Pick<EventPass, 'pass' | 'secret'>,
  ms: number | 'print'
): Promise<string> {
  const w = ms === 'print' ? 'p' : String(windowAt(ms));
  return `rfa-pass:${pass.pass}.${w}.${await mac(pass.secret, `${pass.pass}.${w}`)}`;
}

/** The desk screen's self check-in code now. */
export async function deskCode(competition: string, secret: string, ms: number): Promise<string> {
  const w = String(windowAt(ms, DESK_STEP));
  return `rfa-desk:${competition}.${w}.${await mac(secret, `${competition}.${w}`)}`;
}

export interface ParsedCode {
  id: string;
  window: number | 'print';
  mac: string;
}

export function parsePassCode(text: string): ParsedCode | null {
  const m = /^rfa-pass:([0-9a-f-]{36})\.(p|\d{1,12})\.([A-Za-z0-9_-]{16})$/.exec(text.trim());
  if (!m?.[1] || !m[2] || !m[3] || !UUID.test(m[1])) return null;
  return { id: m[1], window: m[2] === 'p' ? 'print' : Number(m[2]), mac: m[3] };
}

export type CheckResult =
  | { ok: true; pass: EventPass; printed: boolean }
  | { ok: false; reason: 'unknown' | 'forged' | 'old' };

/**
 * The desk checks a scanned code against the passes it downloaded (EV-37): a pass of this event,
 * a genuine mac, and (unless printed) a window near the desk's clock.
 */
export async function checkCode(
  text: string,
  passes: readonly EventPass[],
  ms: number
): Promise<CheckResult> {
  const code = parsePassCode(text);
  const pass = code ? passes.find((p) => p.pass === code.id) : undefined;
  if (!code || !pass) return { ok: false, reason: 'unknown' };
  const w = code.window === 'print' ? 'p' : String(code.window);
  if ((await mac(pass.secret, `${pass.pass}.${w}`)) !== code.mac)
    return { ok: false, reason: 'forged' };
  if (code.window !== 'print' && Math.abs(code.window * PASS_STEP - ms / 1000) > PASS_SLACK)
    return { ok: false, reason: 'old' };
  return { ok: true, pass, printed: code.window === 'print' };
}

/** A scan the desk keeps until it can send it (EV-37). */
export interface DeskScan {
  code: string;
  at: string;
  direction: 'in' | 'out';
  present?: string[];
  present_count?: number;
  /** The hall the desk stood at (judging-hall rule EV-92); left out at the venue's door. */
  hall?: string | null;
}

/** Has this pass already arrived today, on this desk or in the downloaded list? */
export function arrivedToday(
  pass: EventPass,
  queue: readonly DeskScan[],
  sent: readonly string[]
): boolean {
  return (
    pass.arrived === true ||
    sent.includes(pass.pass) ||
    queue.some((s) => s.direction === 'in' && parsePassCode(s.code)?.id === pass.pass)
  );
}
