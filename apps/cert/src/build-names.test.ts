// The Build TB-f2: first names come out only for a reader the database lets read the issue, only
// for learners it hands out (every parent's yes, the switch on), as the first name only.
import { beforeEach, describe, expect, it } from 'vitest';
import { encryptName, loadKeys, toBytea } from './crypto';
import { type Env, handle } from './handler';

const THANDI = '66666666-6666-4666-8666-666666666666';
const SIPHO = '77777777-7777-4777-8777-777777777777';
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  NAME_KEYS: JSON.stringify({ 1: Buffer.alloc(32, 5).toString('base64') }),
  NAME_KEY_CURRENT: '1'
};
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
// A learner's session (ADR-0013): the certificate service doesn't read it, the database does.
const jwt = `${b64url({ alg: 'HS256' })}.${b64url({ sub: THANDI, role: 'authenticated' })}.sig`;

let sent: { fn: string; body: Record<string, unknown>; auth: string | null }[];
let may: boolean;
let rows: unknown[];
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const fn = url.slice(url.lastIndexOf('/') + 1);
  const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
  sent.push({ fn, body, auth: new Headers(init?.headers).get('authorization') });
  if (fn === 'may_read_build_names') return Response.json(may);
  if (fn === 'build_display_names') return Response.json(rows);
  return new Response('{}', { status: 404 });
}) as typeof fetch;
const post = (body: unknown, auth = `Bearer ${jwt}`) =>
  handle(
    new Request('https://robotsforall.org.za/cert/build-names', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: auth },
      body: JSON.stringify(body)
    }),
    env,
    { fetch: fakeFetch, now: () => 1_800_000_000_000 }
  );
const locked = async (learner: string, name: string) => {
  const key = (await loadKeys(env.NAME_KEYS)).get(1);
  if (!key) throw new Error('no key');
  return toBytea(await encryptName(key, learner, name));
};

beforeEach(async () => {
  sent = [];
  may = true;
  rows = [
    {
      learner_id: THANDI,
      certificate_name: await locked(THANDI, 'Thandi Grace Mokoena'),
      key_version: 1
    },
    // Locked for another child: it must not open as Sipho's.
    { learner_id: SIPHO, certificate_name: await locked(THANDI, 'Somebody Else'), key_version: 1 }
  ];
});

describe('POST /cert/build-names', () => {
  it('asks the database as the reader first, then opens first names only', async () => {
    const res = await post({ month: '2027-02', special: 0, lang: 'zu' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ names: { [THANDI]: 'Thandi' } });
    expect(sent.map((s) => [s.fn, s.auth])).toEqual([
      ['may_read_build_names', `Bearer ${jwt}`],
      ['build_display_names', 'Bearer service']
    ]);
    expect(sent[1]?.body).toEqual({ p_month: '2027-02', p_special: 0, p_lang: 'zu' });
  });

  it('gives nothing to someone who may not read it, and checks what is asked', async () => {
    may = false;
    expect(await (await post({ month: '2027-02' })).json()).toEqual({ names: {} });
    expect(sent.map((s) => s.fn)).toEqual(['may_read_build_names']);
    expect((await post({ month: '2027-13' })).status).toBe(400);
    expect((await post({ month: '2027-02', special: 'x' })).status).toBe(400);
    expect((await post({ month: '2027-02', lang: 'EN!' })).status).toBe(400);
    expect((await post({ month: '2027-02' }, 'Bearer nope')).status).toBe(401);
  });
});
