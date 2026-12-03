// Teacher courses TPD-2: the SACE number (locked, never echoed) and course certificates.
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it } from 'vitest';
import { decryptName, encryptName, fromBytea, loadKeys, toBytea } from './crypto';
import { COURSE_PICTURE, cleanSace, endorsedOn, type SiteCourse } from './courses';
import { type Env, handle } from './handler';
import { rekeyNames } from './rekey';
import { drawableSvg, svgShapes } from './svg';

const USER = '44444444-4444-4444-8444-444444444444';
const NOW = 1_800_000_000_000;
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  NAME_KEYS: JSON.stringify({ 1: Buffer.alloc(32, 3).toString('base64') }),
  NAME_KEY_CURRENT: '1',
  SITE_URL: 'https://robotsforall.org.za'
};
const fonts = () =>
  Promise.resolve({
    regular: new Uint8Array(readFileSync('apps/cert/fonts/NotoSans-Regular.ttf')),
    bold: new Uint8Array(readFileSync('apps/cert/fonts/NotoSans-Bold.ttf'))
  });
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64url({ alg: 'HS256' })}.${b64url({ sub: USER, amr: [{ timestamp: NOW / 1000 }] })}.sig`;

const COURSE: SiteCourse = {
  id: 'crr-foundation',
  title: 'Teaching Coding and Robotics with CAPS: Foundation Phase',
  hours: 10,
  modules: ['caps-subject-foundation', 'ct-unplugged'],
  endorsement: null
};

let calls: { fn: string; body: Record<string, unknown>; auth: string }[];
let adult: boolean;
let missing: string | null;
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) return Response.json({ id: USER, email: 't@example.org' });
  if (url.endsWith('/courses.json')) return Response.json([COURSE]);
  const fn = /\/rpc\/(\w+)$/.exec(url)?.[1] ?? '';
  const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
  const auth = new Headers(init?.headers).get('authorization') ?? '';
  calls.push({ fn, body, auth });
  switch (fn) {
    case 'my_sace_saved':
      return adult
        ? Response.json(false)
        : Response.json({ message: 'only adults' }, { status: 403 });
    case 'save_sace_number':
    case 'remove_sace_number':
      return new Response(null, { status: 204 });
    case 'course_certificate_code':
      return missing
        ? Response.json({ message: `not yet: ${missing}` }, { status: 403 })
        : Response.json([{ code: 'RFA-CRSE-23', issued_on: '2026-12-03' }]);
    default:
      return new Response('{}', { status: 404 });
  }
}) as typeof fetch;

const post = (path: string, body: unknown) =>
  handle(
    new Request(`https://robotsforall.org.za${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${jwt}` },
      body: JSON.stringify(body)
    }),
    env,
    { fetch: fakeFetch, now: () => NOW, fonts }
  );

beforeEach(() => {
  calls = [];
  adult = true;
  missing = null;
});

describe('SACE number (PD-8)', () => {
  it('accepts digits only', () => {
    expect(cleanSace('1234 5678')).toBe('12345678');
    expect(cleanSace('12a45')).toBeNull();
    expect(cleanSace('123')).toBeNull();
    expect(cleanSace(12345)).toBeNull();
  });

  it('is locked to the teacher with the name key; never sent or answered in the clear', async () => {
    const res = await post('/cert/sace', { number: '1234 5678', consent: true });
    expect(res.status).toBe(204);
    const saved = calls.find((c) => c.fn === 'save_sace_number');
    expect(saved?.body['p_user']).toBe(USER);
    expect(saved?.body['p_key']).toBe(1);
    expect(JSON.stringify(calls)).not.toContain('12345678');
    const key = (await loadKeys(env.NAME_KEYS)).get(1);
    if (!key) throw new Error('no key');
    const sealed = fromBytea(String(saved?.body['p_number']));
    expect(await decryptName(key, `sace:${USER}`, sealed)).toBe('12345678');
    // Bound to this teacher: it doesn't open for anyone else.
    await expect(decryptName(key, 'sace:someone-else', sealed)).rejects.toThrow();
  });

  it('needs consent, a good number and an adult account', async () => {
    expect((await post('/cert/sace', { number: '12345678' })).status).toBe(422);
    expect((await post('/cert/sace', { number: '12-ab', consent: true })).status).toBe(422);
    adult = false;
    expect((await post('/cert/sace', { number: '12345678', consent: true })).status).toBe(403);
    expect(calls.some((c) => c.fn === 'save_sace_number')).toBe(false);
  });

  it('the teacher removes it as themselves', async () => {
    expect((await post('/cert/sace', { remove: true })).status).toBe(204);
    expect(calls).toEqual([{ fn: 'remove_sace_number', body: {}, auth: `Bearer ${jwt}` }]);
  });
});

describe('course certificates (PD-7)', () => {
  it('the course picture uses only shapes the PDF can draw', () => {
    expect(drawableSvg(COURSE_PICTURE)).toBe(true);
    expect(svgShapes(COURSE_PICTURE).shapes.length).toBeGreaterThan(5);
  });

  it('prints SACE points only while the endorsement covers the day', () => {
    const endorsed = {
      ...COURSE,
      endorsement: { points: 15, from: '2027-03-01', to: '2030-02-28' }
    };
    expect(endorsedOn(endorsed, '2027-02-28')).toBeNull();
    expect(endorsedOn(endorsed, '2027-03-01')).toBe(15);
    expect(endorsedOn(COURSE, '2027-03-01')).toBeNull();
  });

  it('a one-page PDF once the database agrees; the name is used and forgotten', async () => {
    const res = await post('/cert/course', { course: COURSE.id, name: 'Nomsa Dlamini' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="certificate-crr-foundation.pdf"'
    );
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    const asked = calls.find((c) => c.fn === 'course_certificate_code');
    expect(asked?.body).toEqual({
      p_user: USER,
      p_course: COURSE.id,
      p_modules: COURSE.modules
    });
    expect(JSON.stringify(calls)).not.toContain('Nomsa');
  });

  it('not yet when a step is missing; refuses a bad name or course', async () => {
    missing = 'practice';
    const res = await post('/cert/course', { course: COURSE.id, name: 'Nomsa Dlamini' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ message: 'not yet: practice' });
    expect((await post('/cert/course', { course: COURSE.id, name: '1' })).status).toBe(422);
    expect((await post('/cert/course', { course: 'Bad', name: 'Nomsa' })).status).toBe(400);
    expect((await post('/cert/course', { course: 'other-course', name: 'Nomsa' })).status).toBe(
      404
    );
    adult = false;
    expect((await post('/cert/course', { course: COURSE.id, name: 'Nomsa' })).status).toBe(403);
  });
});

describe('name key rotation', () => {
  it('locks a SACE number again with the current key, still bound to the teacher', async () => {
    const two: Env = {
      ...env,
      NAME_KEYS: JSON.stringify({
        1: Buffer.alloc(32, 3).toString('base64'),
        2: Buffer.alloc(32, 4).toString('base64')
      }),
      NAME_KEY_CURRENT: '2'
    };
    const keys = await loadKeys(two.NAME_KEYS);
    const [k1, k2] = [keys.get(1), keys.get(2)];
    if (!k1 || !k2) throw new Error('no key');
    const old = toBytea(await encryptName(k1, `sace:${USER}`, '12345678'));
    let saved: Record<string, unknown>[] = [];
    let asked = 0;
    const db = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const fn = /\/rpc\/(\w+)$/.exec(String(input))?.[1];
      if (fn === 'names_to_rekey')
        return Response.json(
          asked++ === 0
            ? [{ kind: 'sace', id: USER, token_hash: null, name: old, name_key: 1 }]
            : []
        );
      saved = (JSON.parse(String(init?.body)) as { p_rows: Record<string, unknown>[] }).p_rows;
      return Response.json(1);
    }) as typeof fetch;
    const report = await rekeyNames(two, { fetch: db, now: () => NOW }, keys);
    expect(report).toEqual({ rekeyed: 1, unreadable: 0 });
    expect(saved[0]).toMatchObject({ kind: 'sace', id: USER, name_key: 2, old_name_key: 1 });
    expect(await decryptName(k2, `sace:${USER}`, fromBytea(String(saved[0]?.['name'])))).toBe(
      '12345678'
    );
  });
});
