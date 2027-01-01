// The learner sign-in service (ADR-0013 and its amendment; M5 spec §6.4). Served on our own
// hostname at /signin/. The only holder of Supabase's JWT secret.
//   POST /signin/roster  {class_code}            the class's nicknames and pictures
//   POST /signin/pin     {class_code, learner, pin, choose?}
//        checks the picture PIN (or sets a first one) and returns a 30-day learner session
//   POST /signin/card    {secret}   a printed QR sign-in card (events): the same session
//   POST /signin/robot   {robot_name, pin}   a robot name and the picture PIN, on any phone
//   POST /signin/pictures {picture_name, pin} a Junior picture name and the picture PIN (AP-c2)
//                                   (access AP-12): the same session; a first PIN is still
//                                   chosen with the class code, never by robot name alone
//   POST /signin/as      {learner}  "Learn as <child>" on a parent's own phone, or a personal
//                                   learner's own session (family spec FF-4, FP-4): with the
//                                   adult's own session; the database checks they're the guardian
//   POST /signin/forgot  {class_code, learner} | {robot_name} | {picture_name}   *I forgot*
//                                   (access AP-16, migration 0414): each parent and teacher gets a
//                                   one-tap reset notice; the same answer whoever was found
// Limits: 5 wrong PINs lock the learner for 5 minutes (database); per address, per class or name
// and per device rate limits here (access AP-13). Each sign-in body may carry `device`, the phone's
// random id; a learner signing in on a new one sends their parents a notice (AP-c3a, migration
// 0407). Only its hash leaves this service. Answers are no-store and carry no more than the sign-in screen shows.
import { learnerToken } from './jwt';
import { checkPin, hashPin, validPin } from './pin';

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  SUPABASE_URL: string;
  /** The public key, to ask the database as the signed-in adult ("Learn as"). */
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_KEY: string;
  /** Supabase's JWT secret (Settings → API → JWT secret); a Cloudflare secret. */
  SUPABASE_JWT_SECRET: string;
  /** Workers rate limiting bindings (wrangler.jsonc); absent in tests and local runs. */
  BY_ADDRESS?: RateLimiter;
  BY_CLASS?: RateLimiter;
  /** Per device (AP-c3a): the phone's random id, so one phone can't try many names. */
  BY_DEVICE?: RateLimiter;
}

export interface Deps {
  fetch: typeof fetch;
  now: () => number;
}

const CODE = /^[BCDFGHJKLMNPQRSTVWXZbcdfghjklmnpqrstvwxz]{6}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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

async function rpc<T>(env: Env, deps: Deps, fn: string, args: Record<string, unknown>) {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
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
}

/** What Cloudflare tells the Worker about where a request came from. */
interface RequestArea {
  country?: unknown;
  region?: unknown;
  city?: unknown;
}

/**
 * Counts the learner once this month by the request's area (impact reporting IR-31, migration
 * 0343; nothing is counted while the place_counts legal switch is off). The area goes to the
 * database and is dropped there; a failure here never stops the sign-in.
 */
async function countPlace(request: Request, env: Env, deps: Deps, learner: string) {
  const cf = (request as Request & { cf?: RequestArea }).cf;
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : null);
  const country = text(cf?.country);
  if (!country || !/^[A-Z]{2}$/.test(country)) return;
  try {
    await rpc(env, deps, 'count_learner_place', {
      p_learner: learner,
      p_area: { country, region: text(cf?.region), city: text(cf?.city) }
    });
  } catch {
    // Counting is best effort.
  }
}

/** The phone's random device id (AP-c3a), or null when it sent none (an older page). */
const deviceId = (body: Record<string, unknown>): string | null => {
  const d = body['device'];
  return typeof d === 'string' && /^[0-9a-f]{32}$/.test(d) ? d : null;
};

/** Tries per device, when the phone sends its id. */
async function deviceAllowed(env: Env, body: Record<string, unknown>): Promise<boolean> {
  const id = deviceId(body);
  if (!id || !env.BY_DEVICE) return true;
  return (await env.BY_DEVICE.limit({ key: `d:${id}` })).success;
}

/**
 * A learner signed in on this device: the database tells the parents if it is new (AP-c3a). Gives
 * the device's hash once the database has it, for the session's `dv` claim, so a parent or
 * teacher can sign that one phone out later (AP-14, AP-d1); null when it sent no id or the
 * database didn't answer (the session then carries no `dv` and only "sign out everywhere" ends it).
 */
async function seeDevice(
  env: Env,
  deps: Deps,
  body: Record<string, unknown>,
  learner: string
): Promise<string | null> {
  const id = deviceId(body);
  if (!id) return null;
  try {
    const hash = await sha256(`device:${id}`);
    const answer = await rpc<boolean>(env, deps, 'learner_device_seen', {
      p_learner: learner,
      p_device_hash: hash
    });
    return typeof answer === 'boolean' ? hash : null;
  } catch {
    // A notice is best effort: never stop the child signing in.
    return null;
  }
}

interface SignInRow {
  learner_id: string;
  nickname: string;
  avatar: string;
  pin_hash: string | null;
  locked_until: string | null;
  session_version: number;
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (request.method !== 'POST') return reply(405, { message: 'POST only' });
  if (
    ![
      '/signin/roster',
      '/signin/pin',
      '/signin/card',
      '/signin/as',
      '/signin/robot',
      '/signin/pictures',
      '/signin/forgot'
    ].includes(pathname)
  ) {
    return reply(404, { message: 'not found' });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return reply(400, { message: 'send JSON' });
  }
  if (pathname === '/signin/card') return card(request, body, env, deps);
  if (pathname === '/signin/as') return learnAs(request, body, env, deps);
  if (pathname === '/signin/robot') return byName(request, body, env, deps, BY_ROBOT);
  if (pathname === '/signin/pictures') return byName(request, body, env, deps, BY_PICTURES);
  if (pathname === '/signin/forgot') return forgot(request, body, env, deps);
  const code = typeof body['class_code'] === 'string' ? body['class_code'].replace(/\s/g, '') : '';
  if (!CODE.test(code)) return reply(400, { message: 'class code' });
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
  for (const [limiter, key] of [
    [env.BY_ADDRESS, `a:${address}`],
    [env.BY_CLASS, `c:${code.toUpperCase()}`]
  ] as const) {
    if (limiter && !(await limiter.limit({ key })).success) {
      return reply(429, { message: 'too many tries' });
    }
  }
  if (!(await deviceAllowed(env, body))) return reply(429, { message: 'too many tries' });

  if (pathname === '/signin/roster') {
    const rows = await rpc<{ learner_id: string; nickname: string; avatar: string }[]>(
      env,
      deps,
      'sign_in_roster',
      { p_class_code: code }
    );
    if (rows === null) return reply(502, { message: 'try again' });
    return reply(200, { learners: rows });
  }

  // /signin/pin
  const learner = body['learner'];
  const pin = body['pin'];
  if (typeof learner !== 'string' || !UUID.test(learner) || !validPin(pin)) {
    return reply(400, { message: 'learner and pin' });
  }
  const rows = await rpc<SignInRow[]>(env, deps, 'learner_for_sign_in', {
    p_class_code: code,
    p_learner: learner
  });
  const row = rows?.[0];
  if (!row) return reply(404, { message: 'not in this class' });
  if (row.locked_until && Date.parse(row.locked_until) > deps.now()) {
    return reply(423, { message: 'locked', until: row.locked_until });
  }
  if (row.pin_hash === null) {
    // First sign-in, or after a reset: the learner chooses their pictures.
    if (body['choose'] !== true) return reply(409, { message: 'choose a pin' });
    const chosen = await rpc<boolean>(env, deps, 'choose_learner_pin', {
      p_learner: learner,
      p_hash: await hashPin(pin, learner)
    });
    if (!chosen) return reply(409, { message: 'already chosen' });
  } else {
    const ok = await checkPin(pin, learner, row.pin_hash);
    const allowed = await rpc<boolean>(env, deps, 'record_pin_attempt', {
      p_learner: learner,
      p_ok: ok
    });
    if (allowed === false) return reply(423, { message: 'locked' });
    if (!ok) return reply(401, { message: 'wrong pin' });
  }
  await countPlace(request, env, deps, row.learner_id);
  const device = await seeDevice(env, deps, body, row.learner_id);
  const session = await learnerToken(
    env.SUPABASE_JWT_SECRET,
    learner,
    row.session_version,
    Math.floor(deps.now() / 1000),
    device
  );
  return reply(200, {
    token: session.token,
    expires_at: session.expiresAt,
    learner: { id: row.learner_id, nickname: row.nickname, avatar: row.avatar }
  });
}

const sha256 = async (s: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))),
    (b) => b.toString(16).padStart(2, '0')
  ).join('');

/** A QR sign-in card: its secret (never the PIN) names one learner while the card is live. */
async function card(
  request: Request,
  body: Record<string, unknown>,
  env: Env,
  deps: Deps
): Promise<Response> {
  const secret = body['secret'];
  if (typeof secret !== 'string' || !/^[0-9a-f]{64}$/.test(secret)) {
    return reply(400, { message: 'card' });
  }
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (env.BY_ADDRESS && !(await env.BY_ADDRESS.limit({ key: `a:${address}` })).success) {
    return reply(429, { message: 'too many tries' });
  }
  if (!(await deviceAllowed(env, body))) return reply(429, { message: 'too many tries' });
  const rows = await rpc<
    { learner_id: string; nickname: string; avatar: string; session_version: number }[]
  >(env, deps, 'card_for_sign_in', { p_hash: await sha256(secret) });
  const row = rows?.[0];
  if (!row) return reply(404, { message: 'card not valid' });
  await countPlace(request, env, deps, row.learner_id);
  const device = await seeDevice(env, deps, body, row.learner_id);
  const session = await learnerToken(
    env.SUPABASE_JWT_SECRET,
    row.learner_id,
    row.session_version,
    Math.floor(deps.now() / 1000),
    device
  );
  return reply(200, {
    token: session.token,
    expires_at: session.expiresAt,
    learner: { id: row.learner_id, nickname: row.nickname, avatar: row.avatar }
  });
}

/** "Learn as <child>": the adult's own session asks; the database answers only for a guardian. */
async function learnAs(
  request: Request,
  body: Record<string, unknown>,
  env: Env,
  deps: Deps
): Promise<Response> {
  const learner = body['learner'];
  if (typeof learner !== 'string' || !UUID.test(learner))
    return reply(400, { message: 'which child?' });
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(
    request.headers.get('authorization') ?? ''
  )?.[1];
  if (!token || !env.SUPABASE_ANON_KEY) return reply(401, { message: 'sign in first' });
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/guardian_learner_session`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      authorization: `Bearer ${token}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ p_learner: learner })
  });
  if (res.status === 401) return reply(401, { message: 'sign in first' });
  if (!res.ok) return reply(403, { message: 'not your child' });
  const row = (
    (await res.json()) as
      { learner_id: string; nickname: string; avatar: string; session_version: number }[] | null
  )?.[0];
  if (!row) return reply(403, { message: 'not your child' });
  await countPlace(request, env, deps, row.learner_id);
  const session = await learnerToken(
    env.SUPABASE_JWT_SECRET,
    row.learner_id,
    row.session_version,
    Math.floor(deps.now() / 1000)
  );
  return reply(200, {
    token: session.token,
    expires_at: session.expiresAt,
    learner: { id: row.learner_id, nickname: row.nickname, avatar: row.avatar }
  });
}

/** The two kinds of sign-in name (access AP-12): what the body carries and how it is looked up. */
interface NameKind {
  field: 'robot_name' | 'picture_name';
  shape: RegExp;
  prefix: string;
  lookup: string;
  param: string;
}
const BY_ROBOT: NameKind = {
  field: 'robot_name',
  shape: /^[A-Za-z]{3,12}-[0-9]{4}$/,
  prefix: 'r',
  lookup: 'learner_for_robot_sign_in',
  param: 'p_robot_name'
};
const BY_PICTURES: NameKind = {
  field: 'picture_name',
  shape: /^[a-z]{2,10}-[a-z]{2,10}-[0-9]{4}$/,
  prefix: 'p',
  lookup: 'learner_for_picture_sign_in',
  param: 'p_picture_name'
};

/**
 * A robot name (AP-c1) or a Junior picture name (AP-c2) and the picture PIN: rate-limited by
 * address and by name; the same 5-try lockout as the class sign-in. A learner with no PIN yet
 * chooses one with the class code first, so a name alone never sets a PIN.
 */
async function byName(
  request: Request,
  body: Record<string, unknown>,
  env: Env,
  deps: Deps,
  kind: NameKind
): Promise<Response> {
  const raw = body[kind.field];
  const name = typeof raw === 'string' ? raw.trim() : '';
  const pin = body['pin'];
  if (!kind.shape.test(name) || !validPin(pin)) return reply(400, { message: 'name and pin' });
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
  for (const [limiter, key] of [
    [env.BY_ADDRESS, `a:${address}`],
    [env.BY_CLASS, `${kind.prefix}:${name.toLowerCase()}`]
  ] as const) {
    if (limiter && !(await limiter.limit({ key })).success) {
      return reply(429, { message: 'too many tries' });
    }
  }
  if (!(await deviceAllowed(env, body))) return reply(429, { message: 'too many tries' });
  const rows = await rpc<SignInRow[]>(env, deps, kind.lookup, { [kind.param]: name });
  if (rows === null) return reply(502, { message: 'try again' });
  const row = rows[0];
  // The same answer as a wrong PIN, so a name can't be tested on its own; counted for the spike
  // alert like a wrong PIN (AP-c3b), never who.
  if (!row) {
    try {
      await rpc(env, deps, 'count_learner_sign_in_failure', {});
    } catch {
      // Counting is best effort.
    }
    return reply(401, { message: 'wrong name or pin' });
  }
  if (row.locked_until && Date.parse(row.locked_until) > deps.now()) {
    return reply(423, { message: 'locked', until: row.locked_until });
  }
  if (row.pin_hash === null) return reply(409, { message: 'choose a pin with your class' });
  const ok = await checkPin(pin, row.learner_id, row.pin_hash);
  const allowed = await rpc<boolean>(env, deps, 'record_pin_attempt', {
    p_learner: row.learner_id,
    p_ok: ok
  });
  if (allowed === false) return reply(423, { message: 'locked' });
  if (!ok) return reply(401, { message: 'wrong name or pin' });
  await countPlace(request, env, deps, row.learner_id);
  const device = await seeDevice(env, deps, body, row.learner_id);
  const session = await learnerToken(
    env.SUPABASE_JWT_SECRET,
    row.learner_id,
    row.session_version,
    Math.floor(deps.now() / 1000),
    device
  );
  return reply(200, {
    token: session.token,
    expires_at: session.expiresAt,
    learner: { id: row.learner_id, nickname: row.nickname, avatar: row.avatar }
  });
}

/**
 * *I forgot* (AP-16): the learner is found as for a sign-in (class code and nickname, robot name or
 * picture name) under the same limits, and the database tells each parent and teacher, at most once
 * a day per learner. The answer is the same whether or not anyone was found or told, so it can't be
 * used to test names.
 */
async function forgot(
  request: Request,
  body: Record<string, unknown>,
  env: Env,
  deps: Deps
): Promise<Response> {
  const text = (k: string) => (typeof body[k] === 'string' ? (body[k] as string).trim() : '');
  const code = text('class_code').replace(/\s/g, '');
  const learner = text('learner');
  let lookup: { fn: string; args: Record<string, unknown>; key: string };
  if (code && CODE.test(code) && UUID.test(learner)) {
    lookup = {
      fn: 'learner_for_sign_in',
      args: { p_class_code: code, p_learner: learner },
      key: `c:${code.toUpperCase()}`
    };
  } else if (BY_ROBOT.shape.test(text('robot_name'))) {
    const name = text('robot_name');
    lookup = {
      fn: BY_ROBOT.lookup,
      args: { [BY_ROBOT.param]: name },
      key: `r:${name.toLowerCase()}`
    };
  } else if (BY_PICTURES.shape.test(text('picture_name'))) {
    const name = text('picture_name');
    lookup = {
      fn: BY_PICTURES.lookup,
      args: { [BY_PICTURES.param]: name },
      key: `p:${name.toLowerCase()}`
    };
  } else {
    return reply(400, { message: 'who forgot' });
  }
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
  for (const [limiter, key] of [
    [env.BY_ADDRESS, `a:${address}`],
    [env.BY_CLASS, lookup.key]
  ] as const) {
    if (limiter && !(await limiter.limit({ key })).success) {
      return reply(429, { message: 'too many tries' });
    }
  }
  if (!(await deviceAllowed(env, body))) return reply(429, { message: 'too many tries' });
  const rows = await rpc<SignInRow[]>(env, deps, lookup.fn, lookup.args);
  if (rows === null) return reply(502, { message: 'try again' });
  const row = rows[0];
  if (row) {
    const told = await rpc<boolean>(env, deps, 'forgot_learner_pin', { p_learner: row.learner_id });
    if (told === null) return reply(502, { message: 'try again' });
  }
  return reply(202, { message: 'told' });
}
