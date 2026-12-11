// The lesson store (FO-c1, ADR-0028): a foundation lesson passes our lesson checks before it is
// stored; the database is asked as the person; members read locked lessons, nobody else does.
import { describe, expect, it, vi } from 'vitest';
import { checkLesson, lessonHash } from './check';
import { type Env, handle } from './handler';

const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service'
};
const ORG = '33333333-3333-4333-8333-333333333333';

const FRONT = {
  title: 'Wind-up turtle',
  phase: 1,
  grades: [4, 5],
  mechanism: 'crank',
  history: 'Clockwork toys were wound up with a key long before batteries.',
  duration_minutes: 45,
  cost_estimate_zar: 10,
  parts: [{ item: 'cardboard A4', qty: 2 }],
  outcomes: ['Explain how a crank turns', 'Build a moving turtle'],
  safety: { adult_help: true, notes: ['An adult makes holes with the skewer.'] },
  assessment: ['I can turn a crank', 'I can name an axle', 'I can fix a stuck wheel']
};
const BODY =
  '## Predict\nWhat will it do?\n\n## Run\nTurn it.\n\n## Investigate\nWhy?\n\n## Modify\nChange it.\n\n## Make\nMake one.\n';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function call(path: string, init: RequestInit & { token?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.token !== '') headers.set('authorization', `Bearer ${init.token ?? 'user-token'}`);
  return new Request(`https://robotsforall.org.za/lesson-store${path}`, { ...init, headers });
}

describe('checkLesson', () => {
  it('passes a lesson in our format and keeps only its facts and words', () => {
    const r = checkLesson({ ...FRONT, id: 'p1-stolen-01', status: 'published' }, BODY, false);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.front['title']).toBe('Wind-up turtle');
    expect(r.front).not.toHaveProperty('id');
    expect(r.front).not.toHaveProperty('status');
  });

  it('refuses what our lessons refuse, and what foundation lessons cannot have yet', () => {
    const r = checkLesson(
      {
        ...FRONT,
        assessment: ['Turn a crank'],
        templates: ['turtle'],
        safety: { adult_help: false, notes: [] }
      },
      '## Run\nTurn it.\n',
      false
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems).toEqual(
      expect.arrayContaining([
        'templates: not available for foundation lessons yet',
        expect.stringMatching(/^safety\.notes/),
        expect.stringMatching(/^assessment/)
      ])
    );
    const steps = checkLesson(FRONT, '## Run\nTurn it.\n', false);
    expect(!steps.ok && steps.problems).toContain('Missing "## Predict" heading');
  });

  it('gives the same hash for the same lesson and another for a change', async () => {
    const a = checkLesson(FRONT, BODY, false);
    const b = checkLesson({ ...FRONT, title: 'Wind-up tortoise' }, BODY, false);
    if (!a.ok || !b.ok) throw new Error('should pass');
    const h = await lessonHash(a.front, BODY);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await lessonHash(a.front, BODY)).toBe(h);
    expect(await lessonHash(b.front, BODY)).not.toBe(h);
  });
});

describe('the lesson store', () => {
  it('asks for a sign-in', async () => {
    const res = await handle(call('/mine', { token: '' }), env, { fetch: vi.fn() });
    expect(res.status).toBe(401);
  });

  it('saves: a ticket as the editor, then stores as the service role with the hash', async () => {
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const auth = new Headers(init?.headers).get('authorization');
      if (u.endsWith('/begin_foundation_lesson_save')) {
        expect(auth).toBe('Bearer user-token');
        return json(200, '44444444-4444-4444-8444-444444444444');
      }
      expect(u).toMatch(/store_foundation_lesson$/);
      expect(auth).toBe('Bearer service');
      const args = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(args['p_ticket']).toBe('44444444-4444-4444-8444-444444444444');
      expect(args['p_hash']).toMatch(/^[0-9a-f]{64}$/);
      return json(200, 'f-abcdef1234');
    });
    const res = await handle(
      call('/save', {
        method: 'POST',
        body: JSON.stringify({ org: ORG, lesson: null, front: FRONT, body: BODY })
      }),
      env,
      { fetch: fetch as typeof globalThis.fetch }
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: 'f-abcdef1234' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('never stores a lesson that fails the checks, and passes on the database refusal', async () => {
    const fetch = vi.fn(async () =>
      json(403, {
        message: 'only the foundation’s admin or a content editor can write its lessons'
      })
    );
    const bad = await handle(
      call('/save', {
        method: 'POST',
        body: JSON.stringify({ org: ORG, front: FRONT, body: '## Run\n' })
      }),
      env,
      { fetch: fetch as typeof globalThis.fetch }
    );
    expect(bad.status).toBe(422);
    expect(fetch).not.toHaveBeenCalled();
    const refused = await handle(
      call('/save', {
        method: 'POST',
        body: JSON.stringify({ org: ORG, front: FRONT, body: BODY })
      }),
      env,
      { fetch: fetch as typeof globalThis.fetch }
    );
    expect(refused.status).toBe(403);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('serves a lesson to a member only, privately', async () => {
    const lesson = {
      id: 'f-abcdef1234',
      foundation: 'Ubuntu Robotics Trust',
      front: FRONT,
      body: BODY
    };
    const fetch = vi.fn(async (_u: unknown, init?: RequestInit) =>
      json(200, new Headers(init?.headers).get('authorization') === 'Bearer member' ? [lesson] : [])
    );
    const deps = { fetch: fetch as typeof globalThis.fetch };
    const ok = await handle(call('/lesson/f-abcdef1234', { token: 'member' }), env, deps);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toBe('private, no-store');
    expect(await ok.json()).toMatchObject({ foundation: 'Ubuntu Robotics Trust' });
    const no = await handle(call('/lesson/f-abcdef1234', { token: 'outsider' }), env, deps);
    expect(no.status).toBe(404);
    const odd = await handle(call('/lesson/p1-crank-01', { token: 'member' }), env, deps);
    expect(odd.status).toBe(404);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
