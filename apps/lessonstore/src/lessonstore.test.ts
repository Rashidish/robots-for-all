// The lesson store (FO-c1, ADR-0028): a foundation lesson passes our lesson checks before it is
// stored; the database is asked as the person; members read locked lessons, nobody else does.
import { describe, expect, it, vi } from 'vitest';
import { checkLesson, checkPictures, lessonHash } from './check';
import { checkTranslation } from './translate';
import { cleanUp, type Env, handle } from './handler';
import { type Bucket, linkGood, pictureProblem } from './pictures';

function memoryBucket() {
  const objects = new Map<string, ArrayBuffer>();
  const bucket: Bucket = {
    put: async (key, value) => {
      objects.set(key, value);
    },
    get: async (key) => {
      const body = objects.get(key);
      return body ? { body } : null;
    },
    delete: async (keys) => {
      for (const k of Array.isArray(keys) ? keys : [keys]) objects.delete(k);
    }
  };
  return { bucket, objects };
}
const store = memoryBucket();
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  LINK_KEY: 'link-secret',
  PICTURES: store.bucket
};
// A WebP file's first bytes, and a camera JPEG with an Exif segment.
const WEBP = new Uint8Array([
  ...new TextEncoder().encode('RIFF'),
  1,
  0,
  0,
  0,
  ...new TextEncoder().encode('WEBPVP8 ')
]);
const CAMERA_JPEG = new Uint8Array([
  0xff,
  0xd8,
  0xff,
  0xe1,
  0,
  8,
  ...new TextEncoder().encode('Exif'),
  0,
  0,
  0xff,
  0xda
]);
const CANVAS_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 1, 2]);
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

  it('asks for pictures on their own line, saying what they show', () => {
    expect(checkPictures('![A turtle](picture:turtle.webp)')).toEqual([]);
    expect(checkPictures('![](picture:turtle.webp)')).toEqual([
      'Say in words what the picture turtle.webp shows'
    ]);
    expect(checkPictures('Look: ![x](https://example.com/a.png)')[0]).toMatch(/line of its own/);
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
    const fetch = vi.fn(async (u: unknown, init?: RequestInit) =>
      json(
        200,
        new Headers(init?.headers).get('authorization') === 'Bearer member'
          ? String(u).endsWith('/foundation_pictures_for_me')
            ? [{ name: 'shell.webp', key: `${ORG}/f-abcdef1234/shell.webp` }]
            : [lesson]
          : []
      )
    );
    const deps = { fetch: fetch as typeof globalThis.fetch };
    const ok = await handle(call('/lesson/f-abcdef1234', { token: 'member' }), env, deps);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toBe('private, no-store');
    const body = (await ok.json()) as {
      foundation: string;
      pictures: { name: string; url: string }[];
    };
    expect(body.foundation).toBe('Ubuntu Robotics Trust');
    expect(body.pictures[0]?.url).toMatch(
      new RegExp(`^/lesson-store/picture/${ORG}/f-abcdef1234/shell\\.webp\\?e=\\d+&s=[0-9a-f]{64}$`)
    );
    const no = await handle(call('/lesson/f-abcdef1234', { token: 'outsider' }), env, deps);
    expect(no.status).toBe(404);
    const odd = await handle(call('/lesson/p1-crank-01', { token: 'member' }), env, deps);
    expect(odd.status).toBe(404);
    // The lesson, its pictures and its translations, for the member; the lesson for the outsider.
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('checks pictures are what they say, and keeps no camera details', () => {
    expect(pictureProblem('a.webp', WEBP)).toBeNull();
    expect(pictureProblem('a.jpg', CANVAS_JPEG)).toBeNull();
    expect(pictureProblem('a.jpg', CAMERA_JPEG)).toMatch(/camera details/);
    expect(pictureProblem('a.jpg', WEBP)).toMatch(/not a JPEG/);
    expect(pictureProblem('a.webp', new Uint8Array(204_801))).toMatch(/200 KB/);
  });

  it("keeps a picture with an editor's ticket, serves it by signed link, and cleans up", async () => {
    const calls: string[] = [];
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const fn = String(url).split('/').pop() ?? '';
      calls.push(fn);
      if (fn === 'foundation_pictures_for_me') {
        return json(200, [{ name: 'shell.webp', key: `${ORG}/f-abcdef1234/shell.webp` }]);
      }
      if (fn === 'begin_foundation_lesson_save') {
        expect(new Headers(init?.headers).get('authorization')).toBe('Bearer user-token');
        return json(200, '44444444-4444-4444-8444-444444444444');
      }
      if (fn === 'store_foundation_picture') {
        const args = JSON.parse(String(init?.body)) as Record<string, unknown>;
        expect(args).toMatchObject({
          p_name: 'shell.webp',
          p_bytes: WEBP.length,
          p_face_check: 'blurred'
        });
        return json(200, `${ORG}/f-abcdef1234/shell.webp`);
      }
      if (fn === 'foundation_pictures_to_remove')
        return json(200, [`${ORG}/f-abcdef1234/shell.webp`]);
      return json(200, null);
    });
    const deps = { fetch: fetch as typeof globalThis.fetch };
    const noFaceCheck = await handle(
      call(`/picture/f-abcdef1234/shell.webp?org=${ORG}`, { method: 'PUT', body: WEBP }),
      env,
      deps
    );
    expect(noFaceCheck.status).toBe(400);
    const put = await handle(
      call(`/picture/f-abcdef1234/shell.webp?org=${ORG}`, {
        method: 'PUT',
        body: WEBP,
        headers: { 'x-face-check': 'blurred' }
      }),
      env,
      deps
    );
    expect(put.status).toBe(200);
    expect(calls).toContain('store_foundation_picture');
    expect(store.objects.has(`${ORG}/f-abcdef1234/shell.webp`)).toBe(true);

    const links = await handle(call('/pictures/f-abcdef1234'), env, deps);
    const [link] = (await links.json()) as { url: string }[];
    const got = await handle(
      call(link?.url.replace('/lesson-store', '') ?? '', { token: '' }),
      env,
      deps
    );
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('image/webp');
    expect(got.headers.get('content-security-policy')).toContain('sandbox');
    // A changed signature or a run-out link gets nothing.
    const forged = await handle(
      call(
        link?.url.replace('/lesson-store', '').replace(/s=[0-9a-f]+/, 's=' + 'f'.repeat(64)) ?? '',
        { token: '' }
      ),
      env,
      deps
    );
    expect(forged.status).toBe(404);
    expect(await linkGood('link-secret', 'k', '1', 'x', 100)).toBe(false);

    expect(await cleanUp(env, deps)).toBe(1);
    expect(store.objects.size).toBe(0);
  });

  it('checks a translation against the English and stores it with a ticket (FO-c4b)', async () => {
    const english = { front: FRONT, body: BODY };
    const WORDS = {
      title: 'Ufudu olushayelwayo',
      history: 'Amathoyizi ayeshayelwa ngokhiye kudala ngaphambi kwamabhethri.',
      outcomes: ['Chaza ukuthi i-crank iphenduka kanjani', 'Yakha ufudu oluhambayo'],
      parts: [{ item: 'ikhadibhodi A4' }],
      safety_notes: ['Umuntu omdala wenza izimbobo.'],
      assessment: ['Ngiyakwazi ukuphendula', 'Ngiyakwazi ukuqamba', 'Ngiyakwazi ukulungisa']
    };
    const ZU_BODY = BODY.replace('Predict', 'Bikezela');
    expect(checkTranslation('zu', WORDS, ZU_BODY, english)).toMatchObject({ ok: true });
    const bad = checkTranslation(
      'zu',
      { ...WORDS, assessment: ['Ngiyakwazi'], templates: { a: {} }, grades: [4] },
      '## Bikezela\n',
      english
    );
    expect(!bad.ok && bad.problems).toEqual(
      expect.arrayContaining([
        "templates: not part of a foundation lesson's translation",
        "grades: not part of a foundation lesson's translation"
      ])
    );
    const short = checkTranslation(
      'zu',
      { ...WORDS, assessment: ['Ngiyakwazi ukuphendula'] },
      '## Bikezela\n',
      english
    );
    expect(!short.ok && short.problems).toEqual(
      expect.arrayContaining([
        'assessment: the English lesson has 3, this has 1',
        expect.stringMatching(/has 1 sections/)
      ])
    );
    expect(checkTranslation('en', WORDS, ZU_BODY, english).ok).toBe(false);
    expect(checkTranslation('xx', WORDS, ZU_BODY, english).ok).toBe(false);

    const calls: string[] = [];
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      calls.push(u.split('/').pop()?.split('?')[0] ?? '');
      if (u.includes('/rest/v1/foundation_lessons?')) {
        expect(new Headers(init?.headers).get('authorization')).toBe('Bearer user-token');
        return json(200, [{ front: FRONT, body: BODY, checked_hash: 'a'.repeat(64) }]);
      }
      if (u.endsWith('/begin_foundation_lesson_save'))
        return json(200, '44444444-4444-4444-8444-444444444444');
      const args = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(args).toMatchObject({ p_lang: 'zu', p_from: 'a'.repeat(64) });
      return json(200, null);
    });
    const res = await handle(
      call('/translate', {
        method: 'POST',
        body: JSON.stringify({
          org: ORG,
          lesson: 'f-abcdef1234',
          lang: 'zu',
          words: WORDS,
          body: ZU_BODY
        })
      }),
      env,
      { fetch: fetch as typeof globalThis.fetch }
    );
    expect(res.status).toBe(200);
    expect(calls).toEqual([
      'foundation_lessons',
      'begin_foundation_lesson_save',
      'store_foundation_translation'
    ]);
  });
});
