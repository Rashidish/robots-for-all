// The lesson store (foundations spec FO-10 to FO-13, ADR-0028), on our own hostname at
// /lesson-store/. The only writer of foundation lessons; members read them through it.
//   POST /lesson-store/check  {front, body, ai_generated?}            → {problems, hash}
//   POST /lesson-store/save   {org, lesson|null, front, body, ai_generated?}
//        with the editor's own session: the database checks who may write (a ticket), this
//        service runs our lesson checks, then stores the lesson as the service role.
//   GET  /lesson-store/lesson/<id>   with a member's session (learner or staff): the lesson, or
//        "not found" for anyone else, the same as for a lesson that doesn't exist.
//   GET  /lesson-store/mine          the lessons this member may still keep offline (FO-13).
import { checkLesson, lessonHash, MAX_BODY } from './check';

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  SUPABASE_URL: string;
  /** The public key, to ask the database as the person. */
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_KEY: string;
  /** Workers rate limiting binding (wrangler.jsonc); absent in tests and local runs. */
  BY_ADDRESS?: RateLimiter;
}

export interface Deps {
  fetch: typeof fetch;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const LESSON_ID = /^f-[a-z0-9]{10}$/;

const reply = (status: number, body: unknown = null): Response =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      // Locked lessons never sit in a shared cache (FO-12, spec §7).
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer'
    }
  });

async function rpc<T>(
  env: Env,
  deps: Deps,
  fn: string,
  args: Record<string, unknown>,
  asUser?: string
) {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: asUser ? env.SUPABASE_ANON_KEY : env.SUPABASE_SERVICE_KEY,
      authorization: `Bearer ${asUser ?? env.SUPABASE_SERVICE_KEY}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  const text = await res.text();
  const body: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    // Database messages are written for people (roles, the switch) and hold no names.
    const message = String((body as { message?: unknown } | null)?.message ?? 'database error');
    const status = res.status === 401 ? 401 : res.status === 403 ? 403 : 400;
    return { ok: false as const, status, message };
  }
  return { ok: true as const, body: body as T };
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (text.length > MAX_BODY + 40_000) return null;
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const { pathname } = new URL(request.url);
  const route = pathname.replace(/^\/lesson-store/, '');
  const address = request.headers.get('cf-connecting-ip') ?? 'local';
  if (env.BY_ADDRESS && !(await env.BY_ADDRESS.limit({ key: address })).success) {
    return reply(429, { message: 'too many requests: try again in a minute' });
  }
  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return reply(401, { message: 'sign in first' });

  if (route === '/check' || route === '/save') {
    if (request.method !== 'POST') return reply(405, { message: 'POST only' });
    const body = await readJson(request);
    if (!body) return reply(400, { message: 'not JSON, or too big' });
    const ai = body['ai_generated'] === true;
    const checked = checkLesson(body['front'], body['body'], ai);
    if (!checked.ok) return reply(422, { problems: checked.problems });
    const text = body['body'] as string;
    const hash = await lessonHash(checked.front, text);
    if (route === '/check') return reply(200, { problems: [], hash });

    const org = body['org'];
    const lesson = body['lesson'] ?? null;
    if (typeof org !== 'string' || !UUID.test(org))
      return reply(400, { message: 'which foundation?' });
    if (lesson !== null && (typeof lesson !== 'string' || !LESSON_ID.test(lesson))) {
      return reply(400, { message: 'which lesson?' });
    }
    // As the editor: may they write this foundation's lessons?
    const ticket = await rpc<string>(
      env,
      deps,
      'begin_foundation_lesson_save',
      { p_org: org, p_lesson: lesson },
      token
    );
    if (!ticket.ok) return reply(ticket.status, { message: ticket.message });
    const stored = await rpc<string>(env, deps, 'store_foundation_lesson', {
      p_ticket: ticket.body,
      p_front: checked.front,
      p_body: text,
      p_hash: hash,
      p_ai_generated: ai
    });
    if (!stored.ok) return reply(stored.status, { message: stored.message });
    return reply(200, { id: stored.body, hash });
  }

  if (request.method !== 'GET') return reply(405, { message: 'GET only' });
  if (route === '/mine') {
    const mine = await rpc<{ id: string; updated_at: string }[]>(
      env,
      deps,
      'my_foundation_lessons',
      {},
      token
    );
    if (!mine.ok) return reply(mine.status, { message: mine.message });
    return reply(
      200,
      mine.body.map((l) => ({ id: l.id, updated_at: l.updated_at }))
    );
  }
  const id = /^\/lesson\/([^/]+)$/.exec(route)?.[1];
  if (id && LESSON_ID.test(id)) {
    const found = await rpc<unknown[]>(
      env,
      deps,
      'foundation_lesson_for_me',
      { p_lesson: id },
      token
    );
    if (!found.ok) return reply(found.status, { message: found.message });
    const [lesson] = found.body;
    return lesson ? reply(200, lesson) : reply(404, { message: 'not found' });
  }
  return reply(404, { message: 'not found' });
}
