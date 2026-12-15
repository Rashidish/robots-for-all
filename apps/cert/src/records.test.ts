// The record sheet (assessment ASM-6b2): a PDF with full names, only after a recent sign-in, only
// what the database returns (it checks the `named_records` legal switch and who may print), and
// the names never leave the Worker in any other form.
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptName, encryptName, fromBytea, loadKeys, toBytea } from './crypto';
import { type Env, handle } from './handler';
import { cell } from './records';

const LEARNER = '11111111-1111-4111-8111-111111111111';
const CLASS = '33333333-3333-4333-8333-333333333333';
const USER = '44444444-4444-4444-8444-444444444444';
const NOW = 1_800_000_000_000;
const NAME = 'Lindiwe Mokoena';
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  NAME_KEYS: JSON.stringify({ 1: Buffer.alloc(32, 5).toString('base64') }),
  NAME_KEY_CURRENT: '1'
};
const fonts = () =>
  Promise.resolve({
    regular: new Uint8Array(readFileSync('apps/cert/fonts/NotoSans-Regular.ttf')),
    bold: new Uint8Array(readFileSync('apps/cert/fonts/NotoSans-Bold.ttf'))
  });
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (signedIn: number) =>
  `${b64url({ alg: 'HS256' })}.${b64url({ sub: USER, amr: [{ timestamp: signedIn }] })}.sig`;

let asked: { body: Record<string, unknown>; auth: string | null }[];
let dbReply: () => Promise<Response>;
let logged: string[];
let saved: Record<string, unknown>[];
let called: string[];

const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) return Response.json({ id: USER });
  if (url.endsWith('/rpc/set_admission_number')) {
    saved.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return new Response(null, { status: 204 });
  }
  if (url.endsWith('/rpc/record_sheet_rows') || url.endsWith('/rpc/sa_sams_rows')) {
    called.push(url.slice(url.lastIndexOf('/') + 1));
    asked.push({
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      auth: new Headers(init?.headers).get('authorization')
    });
    return dbReply();
  }
  return new Response('{}', { status: 404 });
}) as typeof fetch;

const post = (body: unknown, signedIn = NOW / 1000 - 60, path = '/cert/record-sheet') =>
  handle(
    new Request(`https://robotsforall.org.za${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${jwt(signedIn)}` },
      body: JSON.stringify(body)
    }),
    env,
    { fetch: fakeFetch, now: () => NOW, fonts }
  );

const rows = async () => {
  const key = (await loadKeys(env.NAME_KEYS)).get(1);
  if (!key) throw new Error('no key');
  const results = [
    { title: 'Project 1', slot: 'p1', due: '2027-03-01', status: 'marked', percent: 72.5 },
    { title: 'Test 1', slot: 't1', due: '2027-03-20', status: 'excused', percent: null }
  ];
  const base = { results, class_name: '5A', school: 'Sizwe Primary', grade: 5 };
  return [
    {
      learner_id: LEARNER,
      learner_code: 'RFA-AAAA-11',
      certificate_name: toBytea(await encryptName(key, LEARNER, NAME)),
      key_version: 1,
      ...base
    },
    // No consent for the name: the database sends no name, the sheet leaves it blank.
    {
      learner_id: '22222222-2222-4222-8222-222222222222',
      learner_code: 'RFA-BBBB-22',
      certificate_name: null,
      key_version: null,
      ...base
    }
  ];
};

beforeEach(() => {
  asked = [];
  logged = [];
  saved = [];
  called = [];
  dbReply = async () => Response.json(await rows());
  for (const m of ['log', 'info', 'warn', 'error'] as const)
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => {
      logged.push(a.map(String).join(' '));
    });
});
afterEach(() => vi.restoreAllMocks());

describe('the record sheet', () => {
  it('shows a rounded percentage, the kind of non-submission or a dash', () => {
    const w = (k: string) => k;
    expect(cell({ title: null, slot: 'a', due: null, status: 'marked', percent: 72.5 }, w)).toBe(
      '73%'
    );
    expect(cell({ title: null, slot: 'a', due: null, status: 'missing', percent: null }, w)).toBe(
      'records_missing'
    );
    expect(cell(undefined, w)).toBe('–');
  });

  it('needs a recent sign-in', async () => {
    const res = await post({ class: CLASS }, NOW / 1000 - 13 * 3600);
    expect(res.status).toBe(401);
    expect(asked).toHaveLength(0);
  });

  it('refuses a bad class', async () => {
    expect((await post({ class: 'x' })).status).toBe(400);
    expect(asked).toHaveLength(0);
  });

  it('passes the refusal on while the switch is off or the caller may not print', async () => {
    dbReply = () =>
      Promise.resolve(
        Response.json({ code: '42501', message: 'named records are switched off' }, { status: 403 })
      );
    const res = await post({ class: CLASS });
    expect(res.status).toBe(403);
    expect(res.headers.get('content-type')).not.toContain('pdf');
  });

  it('asks as the service on behalf of the caller and returns a PDF nobody caches', async () => {
    const res = await post({ class: CLASS });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(asked).toEqual([{ body: { p_class: CLASS, p_by: USER }, auth: 'Bearer service' }]);
    const doc = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getSize()).toEqual({ width: 842, height: 595 });
    // The name was opened only here: never logged, never sent back to the database.
    expect(logged.join('\n')).not.toContain('Lindiwe');
    expect(JSON.stringify(asked)).not.toContain('Lindiwe');
  });

  it('runs to more pages for a big class', async () => {
    const one = (await rows())[1];
    dbReply = () =>
      Promise.resolve(
        Response.json(Array.from({ length: 45 }, (_, i) => ({ ...one, learner_code: `RFA-C${i}` })))
      );
    const res = await post({ class: CLASS });
    const doc = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
    expect(doc.getPageCount()).toBe(3);
  });

  it('locks an admission number bound to a new row before it reaches the database (ASM-6b3)', async () => {
    const res = await post(
      { class: CLASS, learner: LEARNER, number: ' 2027/0145 ' },
      undefined,
      '/cert/admission'
    );
    expect(res.status).toBe(204);
    // The plain number (with its slash) never reaches the database; its encrypted bytes are hex,
    // which can hold the digits 0145 by chance.
    expect(JSON.stringify(saved)).not.toContain('2027/0145');
    const [row] = saved as [Record<string, unknown>];
    expect(row).toMatchObject({ p_class: CLASS, p_learner: LEARNER, p_by: USER, p_key: 1 });
    const key = (await loadKeys(env.NAME_KEYS)).get(1);
    if (!key) throw new Error('no key');
    expect(
      await decryptName(key, `admission:${String(row['p_id'])}`, fromBytea(String(row['p_number'])))
    ).toBe('2027/0145');
    // Removing it; a bad number; an old sign-in.
    expect(
      (await post({ class: CLASS, learner: LEARNER, number: null }, undefined, '/cert/admission'))
        .status
    ).toBe(204);
    expect(saved[1]).toMatchObject({ p_number: null, p_id: null });
    expect(
      (
        await post(
          { class: CLASS, learner: LEARNER, number: 'no spaces' },
          undefined,
          '/cert/admission'
        )
      ).status
    ).toBe(400);
    expect(
      (
        await post(
          { class: CLASS, learner: LEARNER, number: '1' },
          NOW / 1000 - 13 * 3600,
          '/cert/admission'
        )
      ).status
    ).toBe(401);
    expect(saved).toHaveLength(2);
    expect(logged.join('\n')).not.toContain('0145');
  });

  it('prints the SA-SAMS capture sheet with the admission numbers it opens (ASM-6b3)', async () => {
    const key = (await loadKeys(env.NAME_KEYS)).get(1);
    if (!key) throw new Error('no key');
    const ID = '99999999-9999-4999-8999-999999999999';
    const base = await rows();
    dbReply = async () =>
      Response.json([
        {
          ...base[0],
          admission_id: ID,
          admission_number: toBytea(await encryptName(key, `admission:${ID}`, '2027/0145')),
          admission_key: 1
        },
        { ...base[1], admission_id: null, admission_number: null, admission_key: null }
      ]);
    const res = await post({ class: CLASS }, undefined, '/cert/sa-sams');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('sa-sams-sheet.pdf');
    expect(called).toEqual(['sa_sams_rows']);
    const doc = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
    expect(doc.getTitle()).toBe('SA-SAMS capture sheet: Coding and Robotics');
    expect(logged.join('\n')).not.toMatch(/0145|Lindiwe/);
  });
});
