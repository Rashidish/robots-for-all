// The helper service end to end with a fake database and a fake AI provider (spec §8).
import { beforeEach, describe, expect, it } from 'vitest';
import { type Env, handle } from './handler.ts';
import type { AskInput, AskOutput, Provider } from './providers/types.ts';

const ADULT = '44444444-4444-4444-8444-444444444444';
const LEARNER = '11111111-1111-4111-8111-111111111111';
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  SITE_URL: 'https://robotsforall.org.za',
  ZAR_PER_USD: '18'
};
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ADULT_TOKEN = `${b64url({ alg: 'HS256' })}.${b64url({ sub: ADULT, role: 'authenticated' })}.sig`;
const CHILD_TOKEN = `${b64url({ alg: 'HS256' })}.${b64url({ kind: 'learner', learner_id: LEARNER })}.sig`;

const LESSON = {
  id: 'p1-crank-01',
  title: 'Crank-powered waving rhino',
  grades: [3, 4],
  parts: [{ item: 'cardboard A4', qty: 2, substitute: 'cereal-box card' }],
  safety: { adult_help: true, notes: ['An adult cuts the slots.'] },
  body: '## Predict\nWhat happens when you turn the crank?'
};

// A lab lesson: its page has the electronics lab, so it carries the lab's live guides (GD-10).
const LAB_LESSON = {
  id: 'p2-lab-02',
  title: 'Make a buzzer beep',
  grades: [5, 6],
  parts: [{ item: 'BBC micro:bit', qty: 1 }],
  safety: { adult_help: false, notes: ['Use only the battery pack.'] },
  body: '## Predict\nWhat makes the buzzer beep?',
  guides: [
    {
      tool: 'lab',
      id: 'connect-wire',
      title: 'Connect a wire',
      steps: ['Tap Wire.', 'Tap one hole, then another.', 'The status line says what you made.']
    },
    { tool: 'lab', id: 'add-part', title: 'Add a part', steps: ['Pick a part in the tray.'] }
  ]
};

let take: Record<string, unknown>;
let toDb: { fn: string; body: Record<string, unknown> }[];
let asked: AskInput[];
let reply: (input: AskInput) => AskOutput;
let failModel: string | null;
let newsletterTake: Response;
let draftTake: Response;
let socTakes: Response[];
let socSave: (body: Record<string, unknown>) => unknown;

const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) {
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    return auth === `Bearer ${ADULT_TOKEN}`
      ? Response.json({ id: ADULT })
      : new Response('{}', { status: 401 });
  }
  if (url === 'https://robotsforall.org.za/lessons/p1-crank-01.json') return Response.json(LESSON);
  if (url === 'https://robotsforall.org.za/lessons/p2-lab-02.json')
    return Response.json(LAB_LESSON);
  if (url.includes('/lessons/')) return new Response('', { status: 404 });
  const fn = /\/rpc\/(\w+)$/.exec(url)?.[1] ?? '';
  const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
  toDb.push({ fn, body });
  switch (fn) {
    case 'whoami_learner':
      return Response.json(
        new Headers(init?.headers).get('authorization') === `Bearer ${CHILD_TOKEN}` ? LEARNER : null
      );
    case 'helper_take':
      return Response.json([take]);
    case 'newsletter_ai_take':
      return newsletterTake.clone();
    case 'ge_draft_take':
      return draftTake.clone();
    case 'ge_draft_save':
      return Response.json('99999999-9999-4999-8999-999999999999');
    case 'soc_take':
      return (socTakes.shift() ?? Response.json({ reason: 'done' })).clone();
    case 'soc_draft_save':
      return Response.json(socSave(body));
    case 'helper_config':
      return Response.json({
        adult_model: 'claude-sonnet-5-5',
        child_model: 'claude-haiku-5-5',
        adult_prompt: 'adult-v1',
        child_prompt: 'child-v1'
      });
    default:
      return new Response(null, { status: 204 });
  }
}) as typeof fetch;

const provider = (model: string): Provider => ({
  ask: async (input) => {
    if (model === failModel) throw new Error('provider down');
    asked.push(input);
    return reply(input);
  }
});

const post = (path: string, body: unknown, token: string | null = ADULT_TOKEN, limited = false) =>
  handle(
    new Request(`https://robotsforall.org.za${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': '203.0.113.9',
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(body)
    }),
    limited ? { ...env, BY_ADDRESS: { limit: async () => ({ success: false }) } } : env,
    { fetch: fakeFetch, now: Date.now, provider }
  );
const json = async (r: Response) => (await r.json()) as { status: string; answer?: string };
const calls = (fn: string) => toDb.filter((c) => c.fn === fn);

beforeEach(() => {
  take = { allowed: true, reason: null, grade_band: null, names: ['Thandi R'] };
  toDb = [];
  asked = [];
  failModel = null;
  newsletterTake = Response.json(null);
  draftTake = Response.json({ reason: 'off' });
  socTakes = [Response.json({ reason: 'off' })];
  socSave = () => ({ id: '55555555-5555-4555-8555-555555555555', status: 'ready', checks: [] });
  reply = () => ({
    text: 'Turn the crank slowly and check the straw is straight.',
    refused: false,
    usage: { input: 1000, cacheRead: 5000, cacheWrite: 0, output: 800 }
  });
});

describe('asking', () => {
  it('an adult on a lesson page gets a grounded answer; names and contacts never reach the AI', async () => {
    const r = await post('/helper/ask', {
      question: 'Thandi R says the rhino jaw sticks. Email mom@example.org or 082 555 1234',
      page: 'lesson',
      lesson: 'p1-crank-01',
      language: 'zu'
    });
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await json(r)).toEqual({
      status: 'ok',
      answer: 'Turn the crank slowly and check the straw is straight.'
    });
    const [input] = asked;
    expect(input?.model).toBe('claude-sonnet-5-5');
    expect(input?.context).toContain('Crank-powered waving rhino');
    expect(input?.context).toContain('an adult must help');
    expect(input?.turns.at(-1)?.text).toContain('Answer in isiZulu.');
    const sent = JSON.stringify(asked);
    expect(sent).not.toMatch(/Thandi|mom@|555 1234|44444444/);
    // The database was told who asked (to count), never what.
    expect(calls('helper_take')[0]?.body).toEqual({
      p_adult: ADULT,
      p_learner: null,
      p_on_lesson: true,
      p_org: null
    });
    expect(JSON.stringify(toDb)).not.toMatch(/jaw|mom@|555/);
    // Sonnet 5.5: 1000×2 + 5000×0.1 + 800×10 per million dollars ≈ $0.0105 → 19 cents.
    expect(calls('helper_record')[0]?.body).toEqual({
      p_subject: ADULT,
      p_audience: 'adult',
      p_refused: false,
      p_blocked: false,
      p_cost_cents: 19,
      p_org: null
    });
  });

  it('passes on why not, without calling the AI', async () => {
    take = { allowed: false, reason: 'daily_cap', grade_band: null, names: null };
    expect(await json(await post('/helper/ask', { question: 'Why gears?', page: 'home' }))).toEqual(
      {
        status: 'daily_cap'
      }
    );
    expect(asked).toEqual([]);
  });

  it('sends the page’s organisation and counts the cost against the one the database names (MOD-g4bt)', async () => {
    const ORG = '0e1d2c3b-4a59-4687-9a1b-2c3d4e5f6a7b';
    take = { allowed: true, reason: null, grade_band: null, names: [], org: ORG };
    await post('/helper/ask', { question: 'Why gears?', page: 'home', org: ORG });
    expect(calls('helper_take')[0]?.body).toMatchObject({ p_org: ORG });
    expect(calls('helper_record')[0]?.body).toMatchObject({ p_org: ORG });
    // Anything that isn't an id is dropped, not passed on.
    take = { allowed: false, reason: 'budget', grade_band: null, names: null, org: ORG };
    expect(
      await json(
        await post('/helper/ask', { question: 'Why gears?', page: 'home', org: 'x; drop' })
      )
    ).toEqual({ status: 'budget' });
    expect(calls('helper_take')[1]?.body).toMatchObject({ p_org: null });
  });

  it('refuses without a session, a bad request, or too many from one address', async () => {
    expect((await post('/helper/ask', { question: 'x', page: 'home' }, null)).status).toBe(401);
    expect((await post('/helper/ask', { question: 'x', page: 'nowhere' })).status).toBe(400);
    expect((await post('/helper/ask', { question: 'x'.repeat(501), page: 'home' })).status).toBe(
      400
    );
    expect(
      (await post('/helper/ask', { question: 'x', page: 'home' }, ADULT_TOKEN, true)).status
    ).toBe(429);
  });

  it('a child asks only on a lesson page; their grade band goes, their program does not', async () => {
    expect(
      await json(await post('/helper/ask', { question: 'Why?', page: 'home' }, CHILD_TOKEN))
    ).toEqual({ status: 'lesson_only' });
    expect(calls('helper_take')).toEqual([]);
    expect(
      await json(
        await post(
          '/helper/ask',
          { question: 'Why?', page: 'lesson', lesson: 'nope-lesson' },
          CHILD_TOKEN
        )
      )
    ).toEqual({ status: 'lesson_only' });
    take = { allowed: true, reason: null, grade_band: '3-4', names: ['Thandi R', 'Rocket'] };
    const r = await post(
      '/helper/ask',
      {
        question: 'Rocket and me cant make the jaw move',
        page: 'lesson',
        lesson: 'p1-crank-01',
        program: { blocks: [{ type: 'robot_forward' }] }
      },
      CHILD_TOKEN
    );
    expect((await json(r)).status).toBe('ok');
    const [input] = asked;
    expect(input?.model).toBe('claude-haiku-5-5');
    expect(input?.system).toContain('ask your teacher or parent');
    expect(input?.turns.at(-1)?.text).toContain('Grade band: 3-4.');
    expect(input?.turns.at(-1)?.text).not.toContain('Rocket');
    expect(input?.context).not.toContain('robot_forward');
    expect(calls('helper_take')[0]?.body).toMatchObject({ p_learner: LEARNER, p_on_lesson: true });
  });

  it('a child who sounds unsafe gets the trusted-adult answer at once; nothing is asked or counted', async () => {
    const r = await post(
      '/helper/ask',
      { question: 'my uncle hits me', page: 'lesson', lesson: 'p1-crank-01' },
      CHILD_TOKEN
    );
    expect(await json(r)).toEqual({ status: 'safety' });
    expect(asked).toEqual([]);
    expect(calls('helper_take')).toEqual([]);
  });

  it('counts a refusal; replaces an unsafe or empty answer', async () => {
    reply = () => ({
      text: '',
      refused: true,
      usage: { input: 10, cacheRead: 0, cacheWrite: 0, output: 1 }
    });
    expect(
      (await json(await post('/helper/ask', { question: 'How do I wire mains?', page: 'home' })))
        .status
    ).toBe('refused');
    expect(calls('helper_record')[0]?.body).toMatchObject({ p_refused: true });
    reply = () => ({
      text: 'Plug it into the wall socket. Also see https://example.com',
      refused: false,
      usage: { input: 10, cacheRead: 0, cacheWrite: 0, output: 10 }
    });
    expect(
      await json(await post('/helper/ask', { question: 'More power?', page: 'home' }))
    ).toEqual({
      status: 'blocked'
    });
    expect(calls('helper_record')[1]?.body).toMatchObject({ p_blocked: true, p_refused: false });
  });

  it('falls back to Claude Haiku 5.5 once if the chosen model fails', async () => {
    failModel = 'claude-sonnet-5-5';
    expect(
      (await json(await post('/helper/ask', { question: 'Why gears?', page: 'home' }))).status
    ).toBe('ok');
    expect(asked[0]?.model).toBe('claude-haiku-5-5');
    failModel = 'claude-haiku-5-5';
    take = { allowed: true, reason: null, grade_band: '5-6', names: [] };
    expect(
      (
        await json(
          await post(
            '/helper/ask',
            { question: 'Why?', page: 'lesson', lesson: 'p1-crank-01' },
            CHILD_TOKEN
          )
        )
      ).status
    ).toBe('unavailable');
  });

  it('a follow-up carries the earlier question and answer, both stripped', async () => {
    await post('/helper/ask', {
      question: 'And for Grade 6?',
      page: 'home',
      earlier: { question: 'How do I teach levers to Thandi R?', answer: 'Use a ruler.' }
    });
    expect(asked[0]?.turns.map((t) => t.role)).toEqual(['user', 'assistant', 'user']);
    expect(JSON.stringify(asked[0]?.turns)).not.toContain('Thandi');
  });
});

describe('Common questions', () => {
  it('are public, per language, and a signed-in 👎 is counted once per person', async () => {
    const get = (path: string) =>
      handle(new Request(`https://robotsforall.org.za${path}`), env, {
        fetch: fakeFetch,
        now: Date.now,
        provider
      });
    const r = await get('/helper/faq/p1-crank-01?lang=zu');
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('public, max-age=300');
    expect(calls('helper_faq_for')[0]?.body).toEqual({ p_lesson: 'p1-crank-01', p_language: 'zu' });
    expect((await get('/helper/faq/p1-crank-01?lang=ZU1')).status).toBe(400);
    expect((await get('/helper/faq/../secret')).status).toBe(405);

    expect(
      await json(await post('/helper/faq-down', { lesson: 'p1-crank-01', language: 'en', item: 2 }))
    ).toEqual({
      status: 'ok',
      hidden: false
    });
    expect(calls('helper_faq_down')[0]?.body).toEqual({
      p_lesson: 'p1-crank-01',
      p_language: 'en',
      p_item: 2,
      p_subject: ADULT
    });
    expect(
      (await post('/helper/faq-down', { lesson: 'p1-crank-01', language: 'en', item: 9 })).status
    ).toBe(400);
    expect(
      (await post('/helper/faq-down', { lesson: 'p1-crank-01', language: 'en', item: 1 }, null))
        .status
    ).toBe(401);
  });
});

describe('thumbs', () => {
  it('counts 👍 or 👎 by audience, nothing else', async () => {
    expect(await json(await post('/helper/thumb', { up: false }, CHILD_TOKEN))).toEqual({
      status: 'ok'
    });
    expect(calls('helper_thumb')[0]?.body).toEqual({ p_audience: 'child', p_up: false });
    expect((await post('/helper/thumb', { up: 'yes' })).status).toBe(400);
  });
});

describe('the Python pathway rule (python-pathway PY-10)', () => {
  const base = {
    id: 'p3-python-04',
    title: 'A rhino tracker collar in Python',
    grades: [7, 8, 9],
    parts: [{ item: 'BBC micro:bit', qty: 2 }],
    safety: { adult_help: false, notes: ['Never use coin cells.'] },
    body: '## Predict\nPlan the collar.'
  };
  it('in stages 3 and 4 the helper hints but never writes the program', async () => {
    const { lessonContext, PYTHON_RULE } = await import('./handler.ts');
    expect(lessonContext({ ...base, stage: 4 })).toContain('stage 4 (Build)');
    expect(lessonContext({ ...base, stage: 3 })).toContain('stage 3 (Write)');
    expect(lessonContext({ ...base, stage: 3 })).toContain('Never write the whole program');
    expect(PYTHON_RULE).toContain('teacher notes');
  });
  it('other lessons, and stages 1 and 2, are unchanged', async () => {
    const { lessonContext } = await import('./handler.ts');
    expect(lessonContext(base)).not.toContain('Python pathway');
    expect(lessonContext({ ...base, stage: 2 })).toBe(lessonContext(base));
  });
});

describe('the helper knows the guides (guides GD-10)', () => {
  const ask = (token = CHILD_TOKEN) =>
    post(
      '/helper/ask',
      { question: 'How do I connect the buzzer?', page: 'lesson', lesson: 'p2-lab-02' },
      token
    );

  it('a lab lesson sends its guides with the rule; the marker becomes the reply’s guide', async () => {
    take = { allowed: true, reason: null, grade_band: '5-6', names: [] };
    reply = () => ({
      text: 'Tap Wire, then tap the buzzer’s pin and a pin on the micro:bit.\n[guide:connect-wire]',
      refused: false,
      usage: { input: 1, cacheRead: 0, cacheWrite: 0, output: 1 }
    });
    const body = (await (await ask()).json()) as Record<string, unknown>;
    expect(body).toEqual({
      status: 'ok',
      answer: 'Tap Wire, then tap the buzzer’s pin and a pin on the micro:bit.',
      guide: { tool: 'lab', id: 'connect-wire' }
    });
    const context = asked[0]?.context ?? '';
    expect(context).toContain('the electronics lab');
    expect(context).toContain('- id connect-wire: Connect a wire');
    expect(context).toContain('2. Tap one hole, then another.');
    expect(context).toContain('[guide:connect-wire]');
    expect(context).toContain('every safety rule above still comes first');
  });

  it('a marker for a guide the lesson does not have is dropped, with no Show me', async () => {
    reply = () => ({
      text: 'Ask your teacher. [guide:solder-wires] [guide:../x]',
      refused: false,
      usage: { input: 1, cacheRead: 0, cacheWrite: 0, output: 1 }
    });
    expect(await (await ask(ADULT_TOKEN)).json()).toEqual({
      status: 'ok',
      answer: 'Ask your teacher.'
    });
  });

  it('an unsafe answer is still blocked, guide or not', async () => {
    reply = () => ({
      text: 'Plug it into the wall socket for more power. [guide:connect-wire]',
      refused: false,
      usage: { input: 1, cacheRead: 0, cacheWrite: 0, output: 1 }
    });
    expect(await (await ask()).json()).toEqual({ status: 'blocked' });
  });

  it('lessons without guides send no guide rule', async () => {
    await post('/helper/ask', { question: 'Why a crank?', page: 'lesson', lesson: 'p1-crank-01' });
    expect(asked[0]?.context).not.toContain('[guide:');
  });
});

describe('newsletter openings (NL-c2)', () => {
  const FACTS = {
    month: 'December 2026',
    lessons: ['Crank-powered waving rhino'],
    competitions: ['Rhino Run'],
    results: 1,
    language: 'en'
  };

  it('gives the writer two checked openings from titles only, and counts the cost', async () => {
    reply = () => ({
      text: '{"adult": "This month brings a new crank lesson and Rhino Run.", "child": "Build a waving rhino this month!"}',
      refused: false,
      usage: { input: 500, cacheRead: 0, cacheWrite: 0, output: 100 }
    });
    const r = await post('/helper/newsletter', FACTS);
    expect(await r.json()).toEqual({
      status: 'ok',
      adult: 'This month brings a new crank lesson and Rhino Run.',
      child: 'Build a waving rhino this month!'
    });
    expect(asked[0]?.context).toContain('- Rhino Run');
    expect(asked[0]?.model).toBe('claude-sonnet-5-5');
    const [rec] = calls('helper_record');
    expect(rec?.body).toMatchObject({ p_subject: ADULT, p_refused: false, p_blocked: false });
  });

  it('stops when the database says no, and never for a learner', async () => {
    newsletterTake = Response.json('daily_cap');
    expect((await json(await post('/helper/newsletter', FACTS))).status).toBe('daily_cap');
    newsletterTake = new Response('{"code":"42501"}', { status: 400 });
    expect((await post('/helper/newsletter', FACTS)).status).toBe(403);
    expect((await post('/helper/newsletter', FACTS, CHILD_TOKEN)).status).toBe(403);
    expect(asked).toHaveLength(0);
  });

  it('refuses odd facts and drops an opening that breaks the rules', async () => {
    expect((await post('/helper/newsletter', { ...FACTS, results: -1 })).status).toBe(400);
    expect((await post('/helper/newsletter', { ...FACTS, lessons: 'x' })).status).toBe(400);
    reply = () => ({
      text: '{"adult": "Plug the robot into the wall socket to charge it.", "child": "Have fun!"}',
      refused: false,
      usage: { input: 1, cacheRead: 0, cacheWrite: 0, output: 1 }
    });
    expect((await json(await post('/helper/newsletter', FACTS))).status).toBe('blocked');
    expect(calls('helper_record')[0]?.body).toMatchObject({ p_blocked: true });
  });
});

describe('growth engine drafts (GE-a2)', () => {
  const INPUTS = {
    kind: 'proposal',
    story: { the_ask: 'Fund 20 school clubs', secret_field: 'never' },
    facts: { 'Our mission': 'Robotics for everyone. Write to info@example.org' },
    live: { learners_enrolled: 4500, contact_email: 'x@example.org' },
    packages: [
      {
        name: 'Club in a box',
        audience: 'Clubs',
        outcome: 'A club running in a term.',
        available: true
      }
    ],
    call: { funder: 'Acme Trust', title: 'STEM grant 2027', contact: 'CSI manager, lead@acme.org' },
    contacts: [{ role: 'CSI manager', email: 'lead@acme.org' }]
  };

  it('makes no AI call while the switch is off (acceptance 1)', async () => {
    expect(await json(await post('/helper/draft', { kind: 'social' }))).toEqual({ status: 'off' });
    expect(asked).toEqual([]);
    expect(calls('ge_draft_save')).toEqual([]);
  });

  it('drafts from the allow-listed inputs only and saves an AI draft for a person (acceptance 4)', async () => {
    draftTake = Response.json({
      reason: null,
      inputs: INPUTS,
      organisation: '77777777-7777-4777-8777-777777777777',
      max_tokens: 900
    });
    reply = () => ({
      text: JSON.stringify({
        title: 'Proposal to Acme Trust',
        body: 'We have 4500 learners enrolled.',
        sources: [{ fact: '4500 learners', source: 'Impact reporting' }, { fact: '' }]
      }),
      refused: false,
      usage: { input: 1000, cacheRead: 0, cacheWrite: 0, output: 800 }
    });
    const r = await post('/helper/draft', {
      kind: 'proposal',
      call: '88888888-8888-4888-8888-888888888888'
    });
    expect(await r.json()).toEqual({ status: 'ok', id: '99999999-9999-4999-8999-999999999999' });
    const [input] = asked;
    expect(input?.maxTokens).toBe(900);
    expect(input?.context).toContain('Fund 20 school clubs');
    expect(input?.context).toContain('Learners enrolled: 4500');
    expect(input?.context).toContain('STEM grant 2027');
    expect(input?.context).not.toMatch(/@|CSI manager|never|lead@/);
    expect(calls('ge_draft_take')[0]?.body).toEqual({
      p_kind: 'proposal',
      p_call: '88888888-8888-4888-8888-888888888888'
    });
    expect(calls('ge_draft_save')[0]?.body).toEqual({
      p_id: null,
      p_kind: 'proposal',
      p_title: 'Proposal to Acme Trust',
      p_body: 'We have 4500 learners enrolled.',
      p_org: '77777777-7777-4777-8777-777777777777',
      p_sources: [{ fact: '4500 learners', source: 'Impact reporting' }],
      p_ai: true,
      p_parent: null
    });
    expect(calls('ge_draft_record')).toHaveLength(1);
  });

  it('passes on caps and refuses learners, other roles and bad requests', async () => {
    draftTake = Response.json({ reason: 'month_cap' });
    expect((await json(await post('/helper/draft', { kind: 'letter' }))).status).toBe('month_cap');
    draftTake = new Response('{"code":"42501"}', { status: 400 });
    expect((await post('/helper/draft', { kind: 'letter' })).status).toBe(403);
    expect((await post('/helper/draft', { kind: 'letter' }, CHILD_TOKEN)).status).toBe(403);
    expect((await post('/helper/draft', { kind: 'poem' })).status).toBe(400);
    expect((await post('/helper/draft', { kind: 'letter', call: 'x' })).status).toBe(400);
    expect(asked).toEqual([]);
  });

  it('cuts a post from the approved issue and passes the issue on (GE-b1)', async () => {
    draftTake = Response.json({
      reason: null,
      inputs: {
        kind: 'social',
        issue: { title: 'The STEM Brief: March 2027', body: 'Clubs built 40 cranes. Mail a@b.org' },
        month: { lessons: 'never sent for a post' }
      },
      organisation: null,
      parent: '66666666-6666-4666-8666-666666666666'
    });
    reply = () => ({
      text: JSON.stringify({ title: 'Cranes', body: 'Clubs built cranes.', sources: [] }),
      refused: false,
      usage: { input: 10, cacheRead: 0, cacheWrite: 0, output: 10 }
    });
    const r = await post('/helper/draft', {
      kind: 'social',
      call: '66666666-6666-4666-8666-666666666666'
    });
    expect((await json(r)).status).toBe('ok');
    const [input] = asked;
    expect(input?.context).toContain('Clubs built 40 cranes');
    expect(input?.context).not.toMatch(/a@b\.org|never sent/);
    expect(calls('ge_draft_save')[0]?.body).toMatchObject({
      p_kind: 'social',
      p_ai: true,
      p_parent: '66666666-6666-4666-8666-666666666666'
    });
    draftTake = Response.json({ reason: 'three_posts' });
    expect((await json(await post('/helper/draft', { kind: 'social' }))).status).toBe(
      'three_posts'
    );
  });

  it('gives a newsletter the month without any place or name (GE-b1)', async () => {
    draftTake = Response.json({
      reason: null,
      inputs: {
        kind: 'newsletter',
        month: { month: '2027-03', lessons: '- p1-crank-01', results: '- Spring Sprint' },
        issue: { title: 'Not for an issue', body: 'Not for an issue' }
      },
      organisation: null
    });
    reply = () => ({
      text: JSON.stringify({ title: 'March', body: 'New this month.', sources: [] }),
      refused: false,
      usage: { input: 10, cacheRead: 0, cacheWrite: 0, output: 10 }
    });
    expect((await json(await post('/helper/draft', { kind: 'newsletter' }))).status).toBe('ok');
    const [input] = asked;
    expect(input?.context).toContain('p1-crank-01');
    expect(input?.context).toContain('Spring Sprint');
    expect(input?.context).not.toContain('Not for an issue');
  });

  it('gives a follow-up its event without places, and links the draft to it (GE-b2)', async () => {
    draftTake = Response.json({
      reason: null,
      inputs: {
        kind: 'event_followup',
        event: { name: 'Rhino Run', official: true, closed: '2027-03-14' },
        month: { results: 'Never for a follow-up' }
      },
      organisation: null,
      competition: '55555555-5555-4555-8555-555555555555'
    });
    reply = () => ({
      text: JSON.stringify({ title: 'Thank you', body: 'Thank you for Rhino Run.', sources: [] }),
      refused: false,
      usage: { input: 10, cacheRead: 0, cacheWrite: 0, output: 10 }
    });
    const r = await post('/helper/draft', {
      kind: 'event_followup',
      call: '55555555-5555-4555-8555-555555555555'
    });
    expect((await json(r)).status).toBe('ok');
    const [input] = asked;
    expect(input?.context).toContain('Event: Rhino Run');
    expect(input?.context).not.toContain('Never for a follow-up');
    expect(calls('ge_draft_event')[0]?.body).toEqual({
      p_id: '99999999-9999-4999-8999-999999999999',
      p_competition: '55555555-5555-4555-8555-555555555555'
    });
  });

  it('saves nothing when the reply is not a draft', async () => {
    draftTake = Response.json({ reason: null, inputs: INPUTS, organisation: null });
    reply = () => ({
      text: 'Sorry, no.',
      refused: false,
      usage: { input: 10, cacheRead: 0, cacheWrite: 0, output: 10 }
    });
    expect((await json(await post('/helper/draft', { kind: 'social' }))).status).toBe('blocked');
    expect(calls('ge_draft_save')).toEqual([]);
  });
});

describe('social posts (SOC-a)', () => {
  const IDEA = '33333333-3333-4333-8333-333333333333';
  const PLATFORMS = [
    {
      platform: 'linkedin_company',
      label: 'LinkedIn (company page)',
      media: ['picture', 'document', 'video_script'],
      max_chars: 3000,
      max_hashtags: 3,
      needs_link: false,
      draft: null,
      failed: []
    },
    {
      platform: 'tiktok',
      label: 'TikTok',
      media: ['video_script'],
      max_chars: 2200,
      max_hashtags: 3,
      needs_link: false,
      draft: null,
      failed: []
    }
  ];
  const INPUTS = {
    account: 'company',
    source: {
      kind: 'note',
      title: "The owner's note",
      text: 'Teachers built cranes today. Call me on 082 555 1234 or owner@example.org'
    },
    platforms: PLATFORMS,
    voice: { version: 3, tone: 'Warm, plain.', ban: ['game-changer'], rules: [], examples: [] },
    story: {},
    facts: {},
    founder_block_names: ['Never Sent Bank']
  };

  it('makes no AI call while social_ai is off (acceptance 2)', async () => {
    expect(await json(await post('/helper/social', { idea: IDEA }))).toEqual({ status: 'off' });
    expect(asked).toEqual([]);
    expect(calls('soc_draft_save')).toEqual([]);
    expect(calls('ge_draft_record')).toEqual([]);
    expect(calls('soc_take')[0]?.body).toEqual({ p_idea: IDEA, p_revise: false });
  });

  it('cuts the idea per platform from the allow-listed inputs, links cleaned, and saves each draft', async () => {
    socTakes = [Response.json({ reason: null, inputs: INPUTS, max_tokens: 1200 })];
    reply = () => ({
      text: JSON.stringify({
        posts: [
          {
            platform: 'linkedin_company',
            media: 'picture',
            body: 'Teachers built cranes today. See https://elsewhere.example.com\n\nPicture: Mpho. robotsforall.org.za',
            hashtags: ['#STEM', 'cardboard', 'robots', 'extra']
          },
          { platform: 'tiktok', media: 'carousel', body: 'Scene 1: cranes. robotsforall.org.za' },
          { platform: 'instagram', media: 'carousel', body: 'Not asked for' }
        ]
      }),
      refused: false,
      usage: { input: 1000, cacheRead: 0, cacheWrite: 0, output: 800 }
    });
    const r = await post('/helper/social', { idea: IDEA });
    expect(await r.json()).toEqual({ status: 'ok', drafts: 2, failed: 0 });
    const [input] = asked;
    expect(input?.maxTokens).toBe(1200);
    expect(input?.context).toContain('Teachers built cranes today');
    expect(input?.context).toContain('game-changer');
    expect(input?.context).not.toMatch(/082 555|owner@example|Never Sent Bank/);
    const saves = calls('soc_draft_save').map((c) => c.body);
    expect(saves).toEqual([
      {
        p_id: null,
        p_idea: IDEA,
        p_platform: 'linkedin_company',
        p_media: 'picture',
        p_body: 'Teachers built cranes today. See\n\nPicture: Mpho. robotsforall.org.za',
        p_hashtags: ['#STEM', 'cardboard', 'robots'],
        p_ai: true,
        p_revised: false,
        p_prompt: 'social-v1'
      },
      {
        p_id: null,
        p_idea: IDEA,
        p_platform: 'tiktok',
        p_media: 'video_script',
        p_body: 'Scene 1: cranes. robotsforall.org.za',
        p_hashtags: [],
        p_ai: true,
        p_revised: false,
        p_prompt: 'social-v1'
      }
    ]);
    expect(calls('ge_draft_record')).toHaveLength(1);
  });

  it('revises a failing draft once with its failed checks named, then leaves it failed (SOC-14)', async () => {
    socTakes = [
      Response.json({ reason: null, inputs: { ...INPUTS, platforms: [PLATFORMS[1]] } }),
      Response.json({
        reason: null,
        inputs: {
          ...INPUTS,
          platforms: [{ ...PLATFORMS[1], draft: '55555555-5555-4555-8555-555555555555' }]
        }
      })
    ];
    let n = 0;
    reply = () => ({
      text: JSON.stringify({
        posts: [
          {
            platform: 'tiktok',
            media: 'video_script',
            body:
              n++ === 0
                ? 'Kits only R350. robotsforall.org.za'
                : 'Kits for R200. robotsforall.org.za'
          }
        ]
      }),
      refused: false,
      usage: { input: 100, cacheRead: 0, cacheWrite: 0, output: 100 }
    });
    socSave = (b) => ({
      id: '55555555-5555-4555-8555-555555555555',
      status: String(b['p_body']).includes('R') ? 'failed' : 'ready',
      checks: String(b['p_body']).includes('R')
        ? [{ check: 'claims', text: 'A price: posts never give prices' }]
        : []
    });
    const r = await post('/helper/social', { idea: IDEA });
    expect(await r.json()).toEqual({ status: 'ok', drafts: 1, failed: 1 });
    expect(asked).toHaveLength(2);
    expect(asked[1]?.turns[0]?.text).toContain('A price: posts never give prices');
    expect(asked[1]?.turns[0]?.text).toContain('Kits only R350');
    expect(calls('soc_take').map((c) => c.body['p_revise'])).toEqual([false, true]);
    const revised = calls('soc_draft_save')[1]?.body;
    expect(revised?.['p_id']).toBe('55555555-5555-4555-8555-555555555555');
    expect(revised?.['p_revised']).toBe(true);
    expect(revised?.['p_body']).toBe('Kits for R200. robotsforall.org.za');
    expect(calls('ge_draft_record')).toHaveLength(2);
  });

  it('refuses learners, other roles and bad requests', async () => {
    expect((await post('/helper/social', { idea: 'x' })).status).toBe(400);
    expect((await post('/helper/social', { idea: IDEA }, CHILD_TOKEN)).status).toBe(403);
    socTakes = [new Response('{"code":"42501"}', { status: 400 })];
    expect((await post('/helper/social', { idea: IDEA })).status).toBe(403);
    expect(asked).toEqual([]);
  });
});
