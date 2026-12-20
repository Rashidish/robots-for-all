// Children's names at events (EN-b): names come out only for an adult the database lets see the
// results, cut to the approved level, keyed by nickname, and never in the clear anywhere else.
import { beforeEach, describe, expect, it } from 'vitest';
import { encryptName, loadKeys, toBytea } from './crypto';
import { cutName } from './event-names';
import { type Env, handle } from './handler';

const USER = '44444444-4444-4444-8444-444444444444';
const COMP = '55555555-5555-4555-8555-555555555555';
const THANDI = '66666666-6666-4666-8666-666666666666';
const SIPHO = '77777777-7777-4777-8777-777777777777';
const NOW = 1_800_000_000_000;
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  NAME_KEYS: JSON.stringify({ 1: Buffer.alloc(32, 5).toString('base64') }),
  NAME_KEY_CURRENT: '1'
};
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64url({ alg: 'HS256' })}.${b64url({ sub: USER, amr: [{ timestamp: NOW / 1000 }] })}.sig`;

let sent: { fn: string; body: Record<string, unknown>; auth: string | null }[];
let may: boolean;
let open: { bodies: string; outside_sa: boolean } | null;
let rows: unknown[];
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) return Response.json({ id: USER });
  const fn = url.slice(url.lastIndexOf('/') + 1);
  const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
  sent.push({ fn, body, auth: new Headers(init?.headers).get('authorization') });
  if (fn === 'may_see_event_names') return Response.json(may);
  if (fn === 'send_event_names') return Response.json(open);
  if (fn === 'event_display_names') return Response.json(rows);
  return new Response('{}', { status: 404 });
}) as typeof fetch;
const post = (body: unknown) =>
  handle(
    new Request('https://robotsforall.org.za/cert/event-names', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${jwt}` },
      body: JSON.stringify(body)
    }),
    env,
    { fetch: fakeFetch, now: () => NOW }
  );
const locked = async (learner: string, name: string) => {
  const keys = await loadKeys(env.NAME_KEYS);
  const key = keys.get(1);
  if (!key) throw new Error('no key');
  return toBytea(await encryptName(key, learner, name));
};

beforeEach(async () => {
  sent = [];
  may = true;
  open = { bodies: 'The district robotics league', outside_sa: false };
  rows = [
    {
      learner_id: THANDI,
      nickname: 'Rocket',
      certificate_name: await locked(THANDI, 'Thandi Grace Mokoena'),
      key_version: 1,
      name_level: 'first_initial'
    },
    {
      learner_id: SIPHO,
      nickname: 'Bolt',
      // Locked for another child: it must not open as Sipho's.
      certificate_name: await locked(THANDI, 'Somebody Else'),
      key_version: 1,
      name_level: 'first'
    }
  ];
});

describe('cutName (EN-5)', () => {
  it('gives the least name the approval allows', () => {
    expect(cutName('Thandi Grace Mokoena', 'first')).toBe('Thandi');
    expect(cutName('Thandi Grace Mokoena', 'first_initial')).toBe('Thandi M.');
    expect(cutName('Thandi', 'first_initial')).toBe('Thandi');
    expect(cutName(' Thandi  Grace Mokoena ', 'full')).toBe('Thandi Grace Mokoena');
  });
});

describe('POST /cert/event-names', () => {
  it('asks the database as the person first, then opens only the names it hands out', async () => {
    const res = await post({ competition: COMP, place: 'results' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ names: [{ nickname: 'Rocket', name: 'Thandi M.' }] });
    expect(sent.map((s) => [s.fn, s.auth])).toEqual([
      ['may_see_event_names', `Bearer ${jwt}`],
      ['event_display_names', 'Bearer service']
    ]);
    expect(sent[1]?.body).toEqual({ p_comp: COMP, p_place: 'results' });
  });

  it('gives nothing to someone who may not see the results, and checks what is asked', async () => {
    may = false;
    expect(await (await post({ competition: COMP, place: 'results' })).json()).toEqual({
      names: []
    });
    expect(sent.map((s) => s.fn)).toEqual(['may_see_event_names']);
    expect((await post({ competition: 'x', place: 'results' })).status).toBe(400);
    expect((await post({ competition: COMP, place: 'newsletter' })).status).toBe(400);
    expect((await post({ competition: COMP, place: 'big_screen' })).status).toBe(200);
    expect((await post({ competition: COMP, place: 'sheets' })).status).toBe(200);
  });

  it('the names file for another body asks as the organiser first, and says which body', async () => {
    may = false;
    const res = await post({ competition: COMP, place: 'other_body' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      bodies: 'The district robotics league',
      outside_sa: false,
      names: [{ nickname: 'Rocket', name: 'Thandi M.' }]
    });
    expect(sent.map((s) => [s.fn, s.auth])).toEqual([
      ['send_event_names', `Bearer ${jwt}`],
      ['event_display_names', 'Bearer service']
    ]);
    expect(sent[1]?.body).toEqual({ p_comp: COMP, p_place: 'other_body' });
  });

  it('a names file that is not open gives no names', async () => {
    open = null;
    const res = await post({ competition: COMP, place: 'other_body' });
    expect(res.status).toBe(403);
    expect(sent.map((s) => s.fn)).toEqual(['send_event_names']);
  });
});
