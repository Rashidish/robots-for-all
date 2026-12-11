// The lesson store (foundations spec FO-10 to FO-13, ADR-0028), on our own hostname at
// /lesson-store/. The only writer of foundation lessons; members read them through it.
//   POST /lesson-store/check  {front, body, ai_generated?}            → {problems, hash}
//   POST /lesson-store/save   {org, lesson|null, front, body, ai_generated?}
//        with the editor's own session: the database checks who may write (a ticket), this
//        service runs our lesson checks, then stores the lesson as the service role.
//   GET  /lesson-store/lesson/<id>   with a member's session (learner or staff): the lesson, or
//        "not found" for anyone else, the same as for a lesson that doesn't exist.
//   GET  /lesson-store/mine          the lessons this member may still keep offline (FO-13).
//   PUT  /lesson-store/picture/<lesson>/<name>?org=<id>   a picture, made safe on the phone, with
//        an editor's save ticket (FO-c4a). DELETE removes it (the bucket is cleaned up hourly).
//   GET  /lesson-store/pictures/<lesson>   signed links to the lesson's pictures, for those the
//        database lets see them (members of a published lesson; staff, drafts too).
//   GET  /lesson-store/picture/<key>?e=&s=   one picture by its signed link.
//   POST /lesson-store/translate  {org, lesson, lang, words, body, ai_generated?}  a translation
//        (FO-15), checked against the English lesson the editor can read, then stored with a ticket.
import { checkLesson, lessonHash, MAX_BODY } from './check';
import { checkTranslation, translationHash } from './translate';
import {
  type Bucket,
  LINK_SECONDS,
  linkGood,
  MAX_PICTURE,
  PICTURE_NAME,
  pictureProblem,
  pictureType,
  sha256,
  signedLink
} from './pictures';

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  SUPABASE_URL: string;
  /** The public key, to ask the database as the person. */
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_KEY: string;
  /** Signs picture links (a long random secret, `wrangler secret put LINK_KEY`). */
  LINK_KEY: string;
  /** The private bucket of lesson pictures (wrangler.jsonc). */
  PICTURES: Bucket;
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

/** Signed links to the pictures the caller may see of one lesson; null when the database says no. */
async function pictureLinks(env: Env, deps: Deps, lesson: string, token: string) {
  const rows = await rpc<{ name: string; key: string }[]>(
    env,
    deps,
    'foundation_pictures_for_me',
    { p_lesson: lesson },
    token
  );
  if (!rows.ok) return null;
  const expires = Math.floor(Date.now() / 1000) + LINK_SECONDS;
  return Promise.all(
    rows.body.map(async (r) => ({
      name: r.name,
      url: await signedLink(env.LINK_KEY, r.key, expires)
    }))
  );
}

const PICTURE_KEY =
  /^\/picture\/([0-9a-f-]{36}\/f-[a-z0-9]{10}\/[a-z0-9][a-z0-9-]{0,38}\.(?:webp|jpg))$/;

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/lesson-store/, '');

  // A picture by its signed link: no session (an <img> sends none), and not counted against the
  // address, as a class on one connection opens many pictures at once.
  const key = request.method === 'GET' ? PICTURE_KEY.exec(route)?.[1] : undefined;
  if (key) {
    const now = Math.floor(Date.now() / 1000);
    const good = await linkGood(
      env.LINK_KEY,
      key,
      url.searchParams.get('e'),
      url.searchParams.get('s'),
      now
    );
    const object = good ? await env.PICTURES.get(key) : null;
    if (!object?.body) return reply(404, { message: 'not found' });
    return new Response(object.body, {
      headers: {
        'content-type': pictureType(key),
        'cache-control': 'private, max-age=3600',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'none'; sandbox"
      }
    });
  }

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

  if (route === '/translate') {
    if (request.method !== 'POST') return reply(405, { message: 'POST only' });
    const body = await readJson(request);
    if (!body) return reply(400, { message: 'not JSON, or too big' });
    const org = body['org'];
    const lesson = body['lesson'];
    if (typeof org !== 'string' || !UUID.test(org))
      return reply(400, { message: 'which foundation?' });
    if (typeof lesson !== 'string' || !LESSON_ID.test(lesson)) {
      return reply(400, { message: 'which lesson?' });
    }
    // The English, as the editor reads it (staff only, by row-level security).
    const res = await deps.fetch(
      `${env.SUPABASE_URL}/rest/v1/foundation_lessons?id=eq.${lesson}&organisation_id=eq.${org}&select=front,body,checked_hash`,
      { headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) return reply(401, { message: 'sign in first' });
    const [english] = res.ok
      ? ((await res.json()) as {
          front: Record<string, unknown>;
          body: string;
          checked_hash: string;
        }[])
      : [];
    if (!english) return reply(404, { message: 'not found' });
    const checked = checkTranslation(body['lang'], body['words'], body['body'], english);
    if (!checked.ok) return reply(422, { problems: checked.problems });
    const text = body['body'] as string;
    const hash = await translationHash(checked.words, text);
    if (body['check_only'] === true) return reply(200, { problems: [], hash });
    const ticket = await rpc<string>(
      env,
      deps,
      'begin_foundation_lesson_save',
      { p_org: org, p_lesson: lesson },
      token
    );
    if (!ticket.ok) return reply(ticket.status, { message: ticket.message });
    const stored = await rpc(env, deps, 'store_foundation_translation', {
      p_ticket: ticket.body,
      p_lang: body['lang'],
      p_words: checked.words,
      p_body: text,
      p_from: english.checked_hash,
      p_hash: hash,
      p_ai_generated: body['ai_generated'] === true
    });
    if (!stored.ok) return reply(stored.status, { message: stored.message });
    return reply(200, { problems: [], hash });
  }

  const picture = /^\/picture\/(f-[a-z0-9]{10})\/([^/]+)$/.exec(route);
  if (picture && (request.method === 'PUT' || request.method === 'DELETE')) {
    const [, lesson = '', name = ''] = picture;
    if (!PICTURE_NAME.test(name)) return reply(400, { message: 'which picture?' });
    if (request.method === 'DELETE') {
      const removed = await rpc(
        env,
        deps,
        'remove_foundation_picture',
        { p_lesson: lesson, p_name: name },
        token
      );
      return removed.ok ? reply(200, {}) : reply(removed.status, { message: removed.message });
    }
    const org = url.searchParams.get('org') ?? '';
    if (!UUID.test(org)) return reply(400, { message: 'which foundation?' });
    const face = request.headers.get('x-face-check');
    if (face !== 'passed' && face !== 'blurred') {
      return reply(400, { message: 'pictures are checked for faces on the phone first' });
    }
    if (Number(request.headers.get('content-length') ?? '0') > MAX_PICTURE) {
      return reply(413, { message: 'a picture is at most 200 KB' });
    }
    const bytes = new Uint8Array(await request.arrayBuffer());
    const problem = pictureProblem(name, bytes);
    if (problem) return reply(422, { problems: [problem] });
    // As the editor: may they change this lesson?
    const ticket = await rpc<string>(
      env,
      deps,
      'begin_foundation_lesson_save',
      { p_org: org, p_lesson: lesson },
      token
    );
    if (!ticket.ok) return reply(ticket.status, { message: ticket.message });
    const before = await pictureLinks(env, deps, lesson, token);
    const objectKey = `${org}/${lesson}/${name}`;
    await env.PICTURES.put(objectKey, bytes.buffer, {
      httpMetadata: { contentType: pictureType(name) }
    });
    const stored = await rpc<string>(env, deps, 'store_foundation_picture', {
      p_ticket: ticket.body,
      p_name: name,
      p_bytes: bytes.length,
      p_sha256: await sha256(bytes.buffer),
      p_face_check: face
    });
    if (!stored.ok) {
      // Never keep a picture the database doesn't know; one it already had stays.
      if (!before?.some((p) => p.name === name)) await env.PICTURES.delete(objectKey);
      return reply(stored.status, { message: stored.message });
    }
    return reply(200, { name });
  }

  if (request.method !== 'GET') return reply(405, { message: 'GET only' });
  const list = /^\/pictures\/(f-[a-z0-9]{10})$/.exec(route)?.[1];
  if (list) {
    const links = await pictureLinks(env, deps, list, token);
    return links ? reply(200, links) : reply(404, { message: 'not found' });
  }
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
    if (!lesson) return reply(404, { message: 'not found' });
    const pictures = (await pictureLinks(env, deps, id, token)) ?? [];
    const translations = await rpc<unknown[]>(
      env,
      deps,
      'foundation_translations_for_me',
      { p_lesson: id },
      token
    );
    return reply(200, {
      ...(lesson as Record<string, unknown>),
      pictures,
      translations: translations.ok ? translations.body : []
    });
  }
  return reply(404, { message: 'not found' });
}

/** Deletes from the bucket the pictures the database no longer has (scheduled, hourly). */
export async function cleanUp(env: Env, deps: Deps): Promise<number> {
  const due = await rpc<string[]>(env, deps, 'foundation_pictures_to_remove', { p_limit: 500 });
  if (!due.ok || !due.body?.length) return 0;
  await env.PICTURES.delete(due.body);
  await rpc(env, deps, 'foundation_pictures_removed', { p_keys: due.body });
  return due.body.length;
}
