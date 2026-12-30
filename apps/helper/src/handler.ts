// The AI helper service (ADR-0018, M6 spec v0.3), on our own hostname at /helper/. The only holder
// of AI provider keys. Nothing a person types is stored or logged; only counts and costs.
//   POST /helper/ask    {question, page, lesson?, language?, earlier?: {question, answer},
//                        program?, run?}
//        an adult (Supabase session) or a child (learner session, lesson pages only) asks
//   POST /helper/thumb  {audience, up}   👍 or 👎 on an answer: a count only
//   GET  /helper/faq/<lesson>?lang=zu   a lesson's Common questions (public, cacheable)
//   POST /helper/faq-down {lesson, language, item}   👎 on a Common question; 3 hide it
//   POST /helper/newsletter {month, lessons, competitions, results, language}   the back office's
//        newsletter writer (owner or communications) gets two short openings (newsletter NL-c2)
//   POST /helper/draft {kind, call?}   the back office's writer gets an AI draft of a proposal,
//        letter, newsletter issue, social post or event follow-up, saved as an "AI draft" for a
//        person to approve (growth engine GE-a2); refused while that kind's switch is off
//   POST /helper/social {idea}   the back office cuts one idea into a text draft per platform,
//        checked and revised once if a check fails (social posts SOC-a); refused while social_ai
//        is off. Nothing is posted.
// Every reply is no-store JSON: {status, answer?, guide?} (guide: {tool, id}, a How do I…? task
// the answer points to, guides GD-10). A status other than "ok" is a reason the page
// shows in the person's language (off, daily_cap, refused, blocked, safety, ...).
import { checkAnswer, soundsUnsafe, unsafeSentence } from '../../../packages/safety/src/check.ts';
import { guidesContext, takeGuide, usableGuides } from './guides.ts';
import { LANGUAGE_NAMES } from './languages.ts';
import { DRAFTER_PROMPT, inputsText, isKind, parseDraft } from './drafter.ts';
import {
  cleanPost,
  SOCIAL_PROMPT,
  SOCIAL_VERSION,
  parsePosts,
  platformsOf,
  reviseAsk,
  socialContext
} from './social.ts';
import { NEWSLETTER_PROMPT, factsText, parseOpenings, readFacts } from './newsletter.ts';
import { promptFor } from './prompts.ts';
import { anthropicProvider } from './providers/anthropic.ts';
import { ALLOWED, costCents, modelFor } from './providers/models.ts';
import type { Provider, Turn } from './providers/types.ts';
import { programForAi, strip } from './strip.ts';

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_KEY: string;
  ANTHROPIC_API_KEY?: string;
  SITE_URL?: string;
  /** Rand per US dollar, for the spend estimate (wrangler.jsonc vars). */
  ZAR_PER_USD?: string;
  BY_ADDRESS?: RateLimiter;
}

export interface Deps {
  fetch: typeof fetch;
  now: () => number;
  /** Tests give a fake provider; otherwise the model's own adapter is made from the key. */
  provider?: (model: string) => Provider;
}

type Audience = 'adult' | 'child';
interface Asker {
  audience: Audience;
  id: string;
  token: string;
}
interface Config {
  adult_model: string;
  child_model: string;
  adult_prompt: string;
  child_prompt: string;
}
interface Take {
  allowed: boolean;
  reason: string | null;
  grade_band: string | null;
  names: string[] | null;
  /** The organisation the question counts against (MOD-g4bt), or null for the platform only. */
  org?: string | null;
}
export interface LessonJson {
  id: string;
  title: string;
  grades: number[];
  parts: { item: string; qty: number; substitute?: string }[];
  safety: { adult_help: boolean; notes: string[] };
  body: string;
  /** Python pathway lessons only: 1 Read, 2 Edit, 3 Write, 4 Build. */
  stage?: number;
  hash?: string;
  /** The live How do I…? tasks of the tool on the lesson's page (guides GD-10); not hashed. */
  guides?: unknown;
}

/**
 * Python pathway PY-10: in stages 3 (Write) and 4 (Build) the learner writes the program, so the
 * helper explains and hints but never writes it for them, whichever prompt version is chosen.
 */
export const PYTHON_RULE = `This is a Python pathway lesson at stage {stage}, where the learner writes the program themselves. Explain an error message or one line, give a hint or the next small step, or point to the lesson's numbered steps. Never write the whole program, a whole function or a whole loop for the learner, even if they ask, and never repeat a full answer from the lesson's teacher notes; say kindly that working it out is the point of this stage. Teachers may get a short example of one idea.`;

const LESSON_ID = /^[a-z0-9-]{3,60}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LANGUAGE = /^[a-z]{2,3}$/;
const PAGES = ['home', 'lesson', 'editor', 'world'] as const;
export const MAX_QUESTION = { adult: 500, child: 200 } as const;
export const MAX_ANSWER = { adult: 1200, child: 700 } as const;

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer'
    }
  });
const answer = (status: string, text?: string, guide?: { tool: string; id: string } | null) =>
  reply(
    200,
    text === undefined ? { status } : { status, answer: text, ...(guide ? { guide } : {}) }
  );

export async function rpc<T>(
  env: Env,
  deps: Deps,
  fn: string,
  args: Record<string, unknown>,
  asToken?: string
): Promise<T | null> {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: asToken ? env.SUPABASE_ANON_KEY : env.SUPABASE_SERVICE_KEY,
      authorization: `Bearer ${asToken ?? env.SUPABASE_SERVICE_KEY}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  if (!res.ok) return null;
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** Who is asking: a learner session (the database says whose) or an adult (Supabase says). */
async function asker(request: Request, env: Env, deps: Deps): Promise<Asker | null> {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(
    request.headers.get('authorization') ?? ''
  )?.[1];
  if (!token) return null;
  let kind: string;
  try {
    const payload = JSON.parse(
      atob((token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/'))
    ) as { kind?: unknown };
    kind = typeof payload.kind === 'string' ? payload.kind : '';
  } catch {
    return null;
  }
  if (kind === 'learner') {
    const id = await rpc<string | null>(env, deps, 'whoami_learner', {}, token);
    return id ? { audience: 'child', id, token } : null;
  }
  const res = await deps.fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${token}` }
  });
  if (!res.ok) return null;
  const user = (await res.json()) as { id?: string };
  return user.id ? { audience: 'adult', id: user.id, token } : null;
}

// The lesson as built by the site (/lessons/<id>.json), kept for 10 minutes per Worker.
const lessons = new Map<string, { at: number; lesson: LessonJson | null }>();
export async function lessonFor(id: string, env: Env, deps: Deps): Promise<LessonJson | null> {
  const hit = lessons.get(id);
  if (hit && deps.now() - hit.at < 10 * 60_000) return hit.lesson;
  const res = await deps.fetch(
    `${env.SITE_URL ?? 'https://robotsforall.org.za'}/lessons/${id}.json`
  );
  const lesson = res.ok ? ((await res.json()) as LessonJson) : null;
  lessons.set(id, { at: deps.now(), lesson });
  return lesson;
}

/** The lesson as context: the same text for every question about it, so it is cached. */
export function lessonContext(l: LessonJson): string {
  const parts = l.parts
    .map((p) => `- ${p.qty} × ${p.item}${p.substitute ? ` (or ${p.substitute})` : ''}`)
    .join('\n');
  return [
    `Lesson: ${l.title} (grades ${l.grades.map((g) => (g === 0 ? 'R' : String(g))).join(', ')})`,
    `Parts:\n${parts}`,
    `Safety: ${l.safety.adult_help ? 'an adult must help with this lesson.' : 'no adult help needed beyond normal supervision.'}\n${l.safety.notes.map((n) => `- ${n}`).join('\n')}`,
    `Lesson text:\n${l.body}`,
    ...(l.stage !== undefined && l.stage >= 3
      ? [
          PYTHON_RULE.replace(
            '{stage}',
            `${String(l.stage)} (${l.stage === 3 ? 'Write' : 'Build'})`
          )
        ]
      : [])
  ].join('\n\n');
}

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max ? v.trim() : null;

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const faq = /^\/helper\/faq\/([a-z0-9-]{3,60})$/.exec(pathname);
  if (faq && request.method === 'GET') {
    const lang = url.searchParams.get('lang') ?? 'en';
    if (!LANGUAGE.test(lang)) return reply(400, { status: 'bad_request' });
    // The edge keeps each lesson's answers for 5 minutes, so a class opening one lesson at once
    // costs one database read (Workers Cache API; absent in tests).
    const edge = (globalThis as { caches?: { default?: Cache } }).caches?.default;
    const key = new Request(`${url.origin}${pathname}?lang=${lang}`);
    const kept = edge ? await edge.match(key) : undefined;
    if (kept) return kept;
    const rows =
      (await rpc<{ item: number; q: string; a: string }[]>(env, deps, 'helper_faq_for', {
        p_lesson: faq[1],
        p_language: lang
      })) ?? [];
    const res = new Response(JSON.stringify({ items: rows }), {
      headers: {
        'content-type': 'application/json',
        // Short, so a hidden answer goes soon; the phone keeps its own copy for offline.
        'cache-control': 'public, max-age=300',
        'x-content-type-options': 'nosniff'
      }
    });
    if (edge) await edge.put(key, res.clone());
    return res;
  }
  if (request.method !== 'POST') return reply(405, { status: 'post_only' });
  if (
    ![
      '/helper/ask',
      '/helper/thumb',
      '/helper/faq-down',
      '/helper/newsletter',
      '/helper/draft',
      '/helper/social'
    ].includes(pathname)
  ) {
    return reply(404, { status: 'not_found' });
  }
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object');
    body = parsed as Record<string, unknown>;
  } catch {
    return reply(400, { status: 'bad_request' });
  }
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (env.BY_ADDRESS && !(await env.BY_ADDRESS.limit({ key: address })).success) {
    return reply(429, { status: 'slow_down' });
  }
  const who = await asker(request, env, deps);
  if (!who) return reply(401, { status: 'sign_in' });

  if (pathname === '/helper/faq-down') {
    const lesson =
      typeof body['lesson'] === 'string' && LESSON_ID.test(body['lesson']) ? body['lesson'] : null;
    const lang =
      typeof body['language'] === 'string' && LANGUAGE.test(body['language'])
        ? body['language']
        : null;
    const item = body['item'];
    if (
      !lesson ||
      !lang ||
      typeof item !== 'number' ||
      !Number.isInteger(item) ||
      item < 0 ||
      item > 7
    ) {
      return reply(400, { status: 'bad_request' });
    }
    const hidden = await rpc<boolean>(env, deps, 'helper_faq_down', {
      p_lesson: lesson,
      p_language: lang,
      p_item: item,
      p_subject: who.id
    });
    if (hidden === true) {
      // Hidden at once (FR-17): the edge's copy of that lesson goes too.
      const edge = (globalThis as { caches?: { default?: Cache } }).caches?.default;
      await edge?.delete(new Request(`${url.origin}/helper/faq/${lesson}?lang=${lang}`));
    }
    return reply(200, { status: 'ok', hidden: hidden === true });
  }

  if (pathname === '/helper/newsletter') return newsletter(who, body, env, deps);
  if (pathname === '/helper/draft') return draft(who, body, env, deps);
  if (pathname === '/helper/social') return social(who, body, env, deps);

  if (pathname === '/helper/thumb') {
    if (typeof body['up'] !== 'boolean') return reply(400, { status: 'bad_request' });
    await rpc(env, deps, 'helper_thumb', { p_audience: who.audience, p_up: body['up'] });
    return answer('ok');
  }

  // --- /helper/ask ---
  const max = MAX_QUESTION[who.audience];
  const question = str(body['question'], max);
  const page = PAGES.find((p) => p === body['page']);
  const lessonId =
    typeof body['lesson'] === 'string' && LESSON_ID.test(body['lesson']) ? body['lesson'] : null;
  const language =
    typeof body['language'] === 'string' && LANGUAGE.test(body['language'])
      ? body['language']
      : 'en';
  const orgId = typeof body['org'] === 'string' && UUID.test(body['org']) ? body['org'] : null;
  if (!question || !page) return reply(400, { status: 'bad_request' });
  const earlierRaw = body['earlier'] as Record<string, unknown> | undefined;
  const earlier =
    earlierRaw && typeof earlierRaw === 'object'
      ? { question: str(earlierRaw['question'], max), answer: str(earlierRaw['answer'], 2000) }
      : null;
  if (earlier && (!earlier.question || !earlier.answer))
    return reply(400, { status: 'bad_request' });

  // A child who sounds unsafe is answered at once, before anything else (spec §7.2).
  if (who.audience === 'child' && soundsUnsafe(question)) return answer('safety');

  // Children: lesson pages only, and the lesson must exist (FR-2).
  const onLesson = page === 'lesson' && lessonId !== null;
  const lesson = lessonId ? await lessonFor(lessonId, env, deps) : null;
  if (who.audience === 'child' && (!onLesson || !lesson)) return answer('lesson_only');

  const take = (
    await rpc<Take[]>(env, deps, 'helper_take', {
      p_adult: who.audience === 'adult' ? who.id : null,
      p_learner: who.audience === 'child' ? who.id : null,
      p_on_lesson: onLesson && lesson !== null,
      // MOD-g4bt: the page's organisation, if it has one; the database checks the asker belongs.
      p_org: orgId
    })
  )?.[0];
  if (!take) return answer('unavailable');
  if (!take.allowed) return answer(take.reason ?? 'unavailable');

  const config = await rpc<Config>(env, deps, 'helper_config', {});
  if (!config) return answer('unavailable');
  const model = modelFor(
    who.audience === 'adult' ? config.adult_model : config.child_model,
    who.audience
  );
  const system = promptFor(
    who.audience === 'adult' ? config.adult_prompt : config.child_prompt,
    who.audience
  );

  // Context: the lesson (cached), plus the program and run for adults in the editor or world.
  const pieces = [lesson ? lessonContext(lesson) : 'No lesson: a general STEM question.'];
  // The guides of the tool on the lesson's page (GD-10): the model may name one by its marker.
  const guides = usableGuides(lesson?.guides);
  if (guides.length) pieces.push(guidesContext(guides));
  if (who.audience === 'adult') {
    const program = programForAi(body['program']);
    if (program) pieces.push(`The program on screen (blocks as JSON):\n${program}`);
    const run = programForAi(body['run'], 3000);
    if (run) pieces.push(`The last robot world run report (JSON):\n${run}`);
  }
  const names = take.names ?? [];
  const turns: Turn[] = [];
  if (earlier?.question && earlier.answer) {
    turns.push({ role: 'user', text: strip(earlier.question, names) });
    turns.push({ role: 'assistant', text: strip(earlier.answer, names) });
  }
  const lead = [
    who.audience === 'child' && take.grade_band ? `Grade band: ${take.grade_band}.` : '',
    `Answer in ${LANGUAGE_NAMES[language] ?? 'English'}.`
  ]
    .filter(Boolean)
    .join(' ');
  turns.push({ role: 'user', text: `${lead}\n\n${strip(question, names)}` });

  const providerFor = deps.provider ?? (() => anthropicProvider(env.ANTHROPIC_API_KEY ?? ''));
  const ask = (m: string) =>
    providerFor(m).ask({
      model: m,
      system,
      context: pieces.join('\n\n'),
      turns,
      maxTokens: 2000
    });
  let used = model;
  let out;
  try {
    out = await ask(model);
  } catch {
    // FR-27: one try on the default model, then the page falls back to Common questions.
    if (model === 'claude-haiku-5-5') return answer('unavailable');
    used = 'claude-haiku-5-5';
    try {
      out = await ask(used);
    } catch {
      return answer('unavailable');
    }
  }
  const cents = ALLOWED[used] ? costCents(used, out.usage, Number(env.ZAR_PER_USD ?? '18')) : 0;
  if (out.refused) {
    await rpc(env, deps, 'helper_record', {
      p_subject: who.id,
      p_audience: who.audience,
      p_refused: true,
      p_blocked: false,
      p_cost_cents: cents,
      p_org: take.org ?? null
    });
    return answer('refused');
  }
  const taken = takeGuide(out.text, guides);
  const checked = checkAnswer(taken.text, MAX_ANSWER[who.audience]);
  await rpc(env, deps, 'helper_record', {
    p_subject: who.id,
    p_audience: who.audience,
    p_refused: false,
    p_blocked: checked.blocked,
    p_cost_cents: cents,
    p_org: take.org ?? null
  });
  return checked.blocked ? answer('blocked') : answer('ok', checked.text, taken.guide);
}

/**
 * Newsletter NL-c2: two short openings for a month's issue, for the back office's writer. The
 * database checks the writer's role and counts it like an adult question (newsletter_ai_take);
 * its cost goes into the month's spend. Only titles and names of lessons and competitions come in.
 */
async function newsletter(
  who: Asker,
  body: Record<string, unknown>,
  env: Env,
  deps: Deps
): Promise<Response> {
  if (who.audience !== 'adult') return reply(403, { status: 'not_allowed' });
  const facts = readFacts(body);
  const language =
    typeof body['language'] === 'string' && LANGUAGE.test(body['language'])
      ? body['language']
      : 'en';
  if (!facts) return reply(400, { status: 'bad_request' });
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/newsletter_ai_take`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      authorization: `Bearer ${who.token}`,
      'content-type': 'application/json'
    },
    body: '{}'
  });
  const text = await res.text();
  // The database refuses anyone but the owner or communications (42501).
  if (!res.ok) {
    return res.status === 401 || res.status === 403 || text.includes('42501')
      ? reply(403, { status: 'not_allowed' })
      : answer('unavailable');
  }
  const reason = (text ? JSON.parse(text) : null) as string | null;
  if (reason) return answer(reason);
  const config = await rpc<Config>(env, deps, 'helper_config', {});
  if (!config) return answer('unavailable');
  const model = modelFor(config.adult_model, 'adult');
  const providerFor = deps.provider ?? (() => anthropicProvider(env.ANTHROPIC_API_KEY ?? ''));
  let out;
  try {
    out = await providerFor(model).ask({
      model,
      system: NEWSLETTER_PROMPT,
      context: factsText(facts),
      turns: [
        { role: 'user', text: `Write both openings in ${LANGUAGE_NAMES[language] ?? 'English'}.` }
      ],
      maxTokens: 600
    });
  } catch {
    return answer('unavailable');
  }
  const cents = ALLOWED[model] ? costCents(model, out.usage, Number(env.ZAR_PER_USD ?? '18')) : 0;
  const openings = out.refused ? null : parseOpenings(out.text);
  await rpc(env, deps, 'helper_record', {
    p_subject: who.id,
    p_audience: 'adult',
    p_refused: out.refused,
    p_blocked: !out.refused && openings === null,
    p_cost_cents: cents
  });
  if (!openings) return answer(out.refused ? 'refused' : 'blocked');
  return reply(200, { status: 'ok', ...openings });
}

/**
 * Growth engine GE-a2: an AI draft for the back office. The database checks the writer's role, the
 * drafting switch for the kind (off: no AI call), the month's cap and the platform's budget, and
 * gives the only inputs allowed (ge_draft_take). The draft is saved as the writer, labelled
 * "AI draft", and checked against the claims list (ge_draft_save); a person approves it.
 */
async function draft(
  who: Asker,
  body: Record<string, unknown>,
  env: Env,
  deps: Deps
): Promise<Response> {
  if (who.audience !== 'adult') return reply(403, { status: 'not_allowed' });
  const kind = body['kind'];
  const call = body['call'] ?? null;
  if (!isKind(kind)) return reply(400, { status: 'bad_request' });
  if (call !== null && (typeof call !== 'string' || !/^[0-9a-f-]{36}$/.test(call)))
    return reply(400, { status: 'bad_request' });
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/ge_draft_take`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      authorization: `Bearer ${who.token}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ p_kind: kind, p_call: call })
  });
  const raw = await res.text();
  if (!res.ok) {
    return res.status === 401 || res.status === 403 || raw.includes('42501')
      ? reply(403, { status: 'not_allowed' })
      : answer('unavailable');
  }
  const taken = (raw ? JSON.parse(raw) : null) as {
    reason: string | null;
    inputs?: unknown;
    organisation?: string | null;
    parent?: string | null;
    competition?: string | null;
    max_tokens?: number;
  } | null;
  if (!taken) return answer('unavailable');
  if (taken.reason) return answer(taken.reason);
  const config = await rpc<Config>(env, deps, 'helper_config', {});
  if (!config) return answer('unavailable');
  const model = modelFor(config.adult_model, 'adult');
  const providerFor = deps.provider ?? (() => anthropicProvider(env.ANTHROPIC_API_KEY ?? ''));
  let out;
  try {
    out = await providerFor(model).ask({
      model,
      system: DRAFTER_PROMPT,
      context: inputsText(taken.inputs, (s) => strip(s)),
      turns: [{ role: 'user', text: `Write the ${kind.replace('_', ' ')} draft.` }],
      maxTokens: Math.min(Math.max(taken.max_tokens ?? 1500, 200), 4000)
    });
  } catch {
    return answer('unavailable');
  }
  const cents = ALLOWED[model] ? costCents(model, out.usage, Number(env.ZAR_PER_USD ?? '18')) : 0;
  await rpc(env, deps, 'ge_draft_record', { p_cents: cents });
  if (out.refused) return answer('refused');
  const drafted = parseDraft(out.text, `AI draft: ${kind.replace('_', ' ')}`);
  const checked = drafted ? checkAnswer(drafted.body, 8000) : null;
  if (!drafted || !checked || checked.blocked) return answer('blocked');
  const saved = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/ge_draft_save`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      authorization: `Bearer ${who.token}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      p_id: null,
      p_kind: kind,
      p_title: drafted.title,
      p_body: checked.text,
      p_org: taken.organisation ?? null,
      p_sources: drafted.sources,
      p_ai: true,
      p_parent: taken.parent ?? null
    })
  });
  if (!saved.ok) return answer('unavailable');
  const id = JSON.parse(await saved.text()) as string;
  if (taken.competition) {
    // GE-b2: an event follow-up is linked to its event, as the writer.
    await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/ge_draft_event`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        authorization: `Bearer ${who.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ p_id: id, p_competition: taken.competition })
    });
  }
  return reply(200, { status: 'ok', id });
}

/** A database call as the writer (their own session), for the role checks in the database. */
async function asWriter(
  who: Asker,
  env: Env,
  deps: Deps,
  fn: string,
  args: Record<string, unknown>
): Promise<{ ok: boolean; status: number; raw: string }> {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      authorization: `Bearer ${who.token}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  return { ok: res.ok, status: res.status, raw: await res.text() };
}

/** A post's text after the safety check (null when it breaks a safety rule), links cleaned. */
const safePost = (body: string): { text: string } | null => {
  const text = cleanPost(body);
  return text && !unsafeSentence(text) ? { text } : null;
};

interface SocialTake {
  reason: string | null;
  inputs?: unknown;
  max_tokens?: number;
}
interface SocialSaved {
  id: string;
  status: 'ready' | 'failed';
  checks: { check: string; text: string }[];
}

/**
 * Social posts SOC-a: one idea cut into a text draft per platform. The database checks the
 * writer's role, the social_ai switch (off: no AI call, acceptance 2), the month's cap and the
 * platform's budget, and gives the only inputs allowed (soc_take). Each post is saved and checked
 * (soc_draft_save, SOC-14); the failing ones are revised by AI once and checked again. A draft
 * that still fails shows its failed checks and can't be approved. Nothing is posted.
 */
async function social(
  who: Asker,
  body: Record<string, unknown>,
  env: Env,
  deps: Deps
): Promise<Response> {
  if (who.audience !== 'adult') return reply(403, { status: 'not_allowed' });
  const idea = body['idea'];
  if (typeof idea !== 'string' || !/^[0-9a-f-]{36}$/.test(idea))
    return reply(400, { status: 'bad_request' });

  const take = async (revise: boolean): Promise<SocialTake | Response> => {
    const t = await asWriter(who, env, deps, 'soc_take', { p_idea: idea, p_revise: revise });
    if (!t.ok) {
      return t.status === 401 || t.status === 403 || t.raw.includes('42501')
        ? reply(403, { status: 'not_allowed' })
        : answer('unavailable');
    }
    const parsed = (t.raw ? JSON.parse(t.raw) : null) as SocialTake | null;
    return parsed ?? answer('unavailable');
  };
  const first = await take(false);
  if (first instanceof Response) return first;
  if (first.reason) return answer(first.reason);
  const config = await rpc<Config>(env, deps, 'helper_config', {});
  if (!config) return answer('unavailable');
  const model = modelFor(config.adult_model, 'adult');
  const providerFor = deps.provider ?? (() => anthropicProvider(env.ANTHROPIC_API_KEY ?? ''));

  const ask = async (t: SocialTake, turn: string) => {
    let out;
    try {
      out = await providerFor(model).ask({
        model,
        system: SOCIAL_PROMPT,
        context: socialContext(t.inputs, (s) => strip(s)),
        turns: [{ role: 'user', text: turn }],
        maxTokens: Math.min(Math.max(t.max_tokens ?? 1500, 200), 4000)
      });
    } catch {
      return null;
    }
    const cents = ALLOWED[model] ? costCents(model, out.usage, Number(env.ZAR_PER_USD ?? '18')) : 0;
    await rpc(env, deps, 'ge_draft_record', { p_cents: cents });
    return out;
  };

  const platforms = platformsOf(first.inputs);
  const out = await ask(first, 'Write one post for each platform listed.');
  if (!out) return answer('unavailable');
  if (out.refused) return answer('refused');
  const posts = parsePosts(out.text, platforms);
  if (posts.length === 0) return answer('blocked');

  let saved = 0;
  let failed: (SocialSaved & { platform: string; media: string; body: string })[] = [];
  for (const p of posts) {
    const checked = safePost(p.body);
    if (!checked) continue;
    const s = await asWriter(who, env, deps, 'soc_draft_save', {
      p_id: null,
      p_idea: idea,
      p_platform: p.platform,
      p_media: p.media,
      p_body: checked.text,
      p_hashtags: p.hashtags,
      p_ai: true,
      p_revised: false,
      p_prompt: SOCIAL_VERSION
    });
    if (!s.ok) continue;
    const r = JSON.parse(s.raw) as SocialSaved;
    saved++;
    if (r.status === 'failed')
      failed.push({ ...r, platform: p.platform, media: p.media, body: checked.text });
  }
  if (saved === 0) return answer('blocked');

  // SOC-14: the failing drafts are revised by AI once, then shown with the failed checks named.
  if (failed.length > 0) {
    const again = await take(true);
    if (!(again instanceof Response) && !again.reason) {
      const fixOut = await ask(again, reviseAsk(failed));
      const fixes =
        fixOut && !fixOut.refused ? parsePosts(fixOut.text, platformsOf(again.inputs)) : [];
      const still: typeof failed = [];
      for (const f of failed) {
        const fix = fixes.find((x) => x.platform === f.platform);
        const checked = fix ? safePost(fix.body) : null;
        const s = await asWriter(who, env, deps, 'soc_draft_save', {
          p_id: f.id,
          p_idea: null,
          p_platform: null,
          p_media: checked && fix ? fix.media : null,
          p_body: checked ? checked.text : f.body,
          p_hashtags: checked && fix ? fix.hashtags : null,
          p_ai: true,
          p_revised: true,
          p_prompt: SOCIAL_VERSION
        });
        const r = s.ok ? (JSON.parse(s.raw) as SocialSaved) : f;
        if (r.status === 'failed') still.push({ ...f, ...r });
      }
      failed = still;
    }
  }
  return reply(200, { status: 'ok', drafts: saved, failed: failed.length });
}
