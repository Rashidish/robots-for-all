// The child's badge wall as a PDF poster with the certificate name (badge wall BW-4, BW-b2).
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it } from 'vitest';
import { encryptName, loadKeys, toBytea } from './crypto';
import { type Env, handle } from './handler';
import { MAX_ON_POSTER, posterAwards } from './poster';

const LEARNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '55555555-5555-4555-8555-555555555555';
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
const award = (i: number) => `22222222-2222-4222-8222-${String(i).padStart(12, '0')}`;

/** The awards the database lets this parent print, by award id. */
let mine: Map<string, Record<string, unknown>>;
let calls: string[];
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user'))
    return Response.json({ id: USER, email: 'parent@example.org' });
  if (url.endsWith('.svg'))
    return new Response(readFileSync('content/badges/lever-master.svg', 'utf8'));
  const fn = /\/rpc\/(\w+)$/.exec(url)?.[1] ?? '';
  calls.push(fn);
  const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
  if (fn === 'certificates_for') {
    const r = body['p_by'] === USER ? mine.get(String(body['p_award'])) : undefined;
    return Response.json(r ? [r] : []);
  }
  if (fn === 'certificate_label') return Response.json('Sizwe Primary');
  return new Response('{}', { status: 404 });
}) as typeof fetch;

const post = (body: unknown) =>
  handle(
    new Request('https://robotsforall.org.za/cert/badge-poster', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${jwt}` },
      body: JSON.stringify(body)
    }),
    env,
    { fetch: fakeFetch, now: () => NOW, fonts }
  );

async function give(i: number, over: Record<string, unknown> = {}) {
  const key = (await loadKeys(env.NAME_KEYS)).get(1);
  if (!key) throw new Error('no key');
  mine.set(award(i), {
    award_id: award(i),
    learner_id: LEARNER,
    badge_id: 'lever-master',
    awarded_at: `2026-11-${String(10 + (i % 18)).padStart(2, '0')}T10:00:00Z`,
    code: 'RFA-ABCD-23',
    certificate_name: toBytea(await encryptName(key, LEARNER, 'Thandiwe Radebe')),
    key_version: 1,
    language: 'en',
    ...over
  });
}

beforeEach(() => {
  mine = new Map();
  calls = [];
});

describe('the badge wall poster (BW-b2)', () => {
  it('a parent gets one A4 page, never stored, with no name in the file name', async () => {
    for (let i = 0; i < 3; i++) await give(i);
    const res = await post({ awards: [award(0), award(1), award(2)] });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="badge-poster.pdf"');
    const bytes = new Uint8Array(await res.arrayBuffer());
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const [w, h] = [doc.getPage(0).getWidth(), doc.getPage(0).getHeight()];
    expect([Math.round(w), Math.round(h)]).toEqual([595, 842]);
    expect(bytes.length).toBeLessThan(80_000);
    // Each badge is checked with the database, which decides who may print it.
    expect(calls.filter((c) => c === 'certificates_for')).toHaveLength(3);
  });

  it('a full wall still fits one page: the rest are counted', async () => {
    for (let i = 0; i < 25; i++) await give(i);
    const res = await post({ awards: Array.from({ length: 25 }, (_, i) => award(i)) });
    expect(res.status).toBe(200);
    const doc = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
    expect(doc.getPageCount()).toBe(1);
  });

  it('without the name consent the poster prints with a blank line', async () => {
    await give(0, { certificate_name: null, key_version: null });
    expect((await post({ awards: [award(0)] })).status).toBe(200);
  });

  it('refuses a badge that is not yours, without echoing anything', async () => {
    await give(0);
    const res = await post({ awards: [award(0), award(9)] });
    expect(res.status).toBe(404);
    expect(await res.text()).not.toMatch(/Thandi/);
  });

  it('one child at a time', async () => {
    await give(0);
    await give(1, { learner_id: OTHER });
    expect((await post({ awards: [award(0), award(1)] })).status).toBe(400);
  });

  it('checks the list it is sent', () => {
    expect(posterAwards([award(0)])).toEqual([award(0)]);
    expect(posterAwards([])).toBeNull();
    expect(posterAwards('x')).toBeNull();
    expect(posterAwards(['nope'])).toBeNull();
    expect(posterAwards([award(0), award(0)])).toBeNull();
    expect(posterAwards(Array.from({ length: MAX_ON_POSTER + 1 }, (_, i) => award(i)))).toBeNull();
  });
});
