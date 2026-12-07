// Guest teams (event builder EV-c): names are locked here, bound to the team and seat, and opened
// only for the organiser with a recent sign-in; the database decides everything else.
import { describe, expect, it, beforeEach } from 'vitest';
import { decryptName, encryptName, fromBytea, loadKeys, toBytea } from './crypto';
import { coachBinding, memberBinding } from './guests';
import { type Env, handle } from './handler';

const USER = '44444444-4444-4444-8444-444444444444';
const COMP = '55555555-5555-4555-8555-555555555555';
const NOW = 1_800_000_000_000;
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  NAME_KEYS: JSON.stringify({ 1: Buffer.alloc(32, 5).toString('base64') }),
  NAME_KEY_CURRENT: '1'
};
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (signedIn: number) =>
  `${b64url({ alg: 'HS256' })}.${b64url({ sub: USER, amr: [{ timestamp: signedIn }] })}.sig`;

let sent: { fn: string; body: Record<string, unknown>; auth: string | null }[];
let names: unknown[];
const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) return Response.json({ id: USER });
  const fn = url.slice(url.lastIndexOf('/') + 1);
  const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
  sent.push({ fn, body, auth: new Headers(init?.headers).get('authorization') });
  if (fn === 'register_guest_team') {
    if ((body['p_members'] as unknown[]).length > 2)
      return Response.json({ message: 'a team here has 2 to 2 members' }, { status: 400 });
    return Response.json(body['p_id']);
  }
  if (fn === 'guest_names') return Response.json(names);
  return new Response('{}', { status: 404 });
}) as typeof fetch;

const post = (path: string, body: unknown, signedIn = NOW / 1000 - 60) =>
  handle(
    new Request(`https://robotsforall.org.za${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${jwt(signedIn)}` },
      body: JSON.stringify(body)
    }),
    env,
    { fetch: fakeFetch, now: () => NOW }
  );

const registration = {
  code: 'bcdfg23456',
  adult: true,
  team: { name: 'Bolt Rhinos', school: 'Sunrise Primary', province: 'GP' },
  coach_name: 'Thabo Nkosi',
  members: [
    { name: 'Lindiwe Mokoena', birth_year: 2012, gender: 'female' },
    { name: 'Sipho Dlamini', birth_year: 2013, gender: 'male' }
  ]
};

beforeEach(() => {
  sent = [];
  names = [];
});

describe('POST /cert/guest-team', () => {
  it('locks each name to the new team and its seat, and sends no name in the clear', async () => {
    const res = await post('/cert/guest-team', registration);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const [call] = sent;
    expect(call?.fn).toBe('register_guest_team');
    expect(call?.auth).toBe('Bearer service');
    const b = call?.body ?? {};
    expect(b['p_code']).toBe('BCDFG23456');
    expect(b['p_coach']).toBe(USER);
    expect(b['p_team']).toEqual(registration.team);
    const raw = JSON.stringify(b);
    expect(raw).not.toContain('Lindiwe');
    expect(raw).not.toContain('Thabo');
    const key = (await loadKeys(env.NAME_KEYS)).get(1);
    if (!key) throw new Error('no key');
    const team = String(b['p_id']);
    const members = b['p_members'] as { name_enc: string; birth_year: number; gender: string }[];
    expect(members.map((m) => m.gender)).toEqual(['female', 'male']);
    expect(
      await decryptName(key, memberBinding(team, 2), fromBytea(members[1]?.name_enc ?? ''))
    ).toBe('Sipho Dlamini');
    // Bound: the same ciphertext doesn't open for another seat.
    await expect(
      decryptName(key, memberBinding(team, 1), fromBytea(members[1]?.name_enc ?? ''))
    ).rejects.toThrow();
    expect(
      await decryptName(key, coachBinding(team), fromBytea(String(b['p_coach_name_enc'])))
    ).toBe('Thabo Nkosi');
    expect((await res.json()) as unknown).toEqual({ id: team });
  });

  it('sends only the fields given, and refuses bad ones before the database', async () => {
    await post('/cert/guest-team', {
      ...registration,
      coach_name: undefined,
      members: [
        { birth_year: 2012, gender: 'female' },
        { birth_year: 2014, gender: 'male' }
      ]
    });
    expect(sent[0]?.body['p_members']).toEqual([
      { gender: 'female', birth_year: 2012 },
      { gender: 'male', birth_year: 2014 }
    ]);
    expect(sent[0]?.body['p_coach_name_enc']).toBeNull();
    expect((await post('/cert/guest-team', { ...registration, adult: false })).status).toBe(400);
    expect((await post('/cert/guest-team', { ...registration, code: 'short' })).status).toBe(400);
    expect(
      (await post('/cert/guest-team', { ...registration, team: { name: '<b>' } })).status
    ).toBe(422);
    expect(
      (
        await post('/cert/guest-team', {
          ...registration,
          team: { name: 'Ok Team', province: 'XX' }
        })
      ).status
    ).toBe(422);
    expect(
      (
        await post('/cert/guest-team', {
          ...registration,
          members: [{ birth_year: 1800, gender: 'female' }]
        })
      ).status
    ).toBe(422);
    // Gender is always asked, female or male (EV-f part 3).
    for (const gender of [undefined, 'other', ''])
      expect(
        (
          await post('/cert/guest-team', {
            ...registration,
            members: [{ birth_year: 2012, gender }]
          })
        ).status
      ).toBe(422);
    expect(
      (
        await post('/cert/guest-team', {
          ...registration,
          members: Array(9).fill({ birth_year: 2012, gender: 'male' })
        })
      ).status
    ).toBe(400);
    expect(sent).toHaveLength(1);
  });

  it('passes the database’s refusal on, without names', async () => {
    const res = await post('/cert/guest-team', {
      ...registration,
      members: [
        ...registration.members,
        { name: 'Third Child', birth_year: 2012, gender: 'female' }
      ]
    });
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).toContain('2 to 2 members');
    expect(text).not.toContain('Third');
  });
});

describe('POST /cert/guest-names', () => {
  it('opens the names for the organiser, asked as them, with a recent sign-in only', async () => {
    const key = (await loadKeys(env.NAME_KEYS)).get(1);
    if (!key) throw new Error('no key');
    const team = '66666666-6666-4666-8666-666666666666';
    names = [
      {
        team_id: team,
        member_id: 'm1',
        seat: 1,
        name_enc: toBytea(await encryptName(key, memberBinding(team, 1), 'Lindiwe Mokoena')),
        coach_name_enc: toBytea(await encryptName(key, coachBinding(team), 'Thabo Nkosi')),
        key_version: 1
      },
      {
        team_id: team,
        member_id: 'm2',
        seat: 2,
        // Copied from seat 1: it doesn't open here.
        name_enc: toBytea(await encryptName(key, memberBinding(team, 1), 'Moved Name')),
        coach_name_enc: null,
        key_version: 1
      }
    ];
    expect(
      (await post('/cert/guest-names', { competition: COMP }, NOW / 1000 - 13 * 3600)).status
    ).toBe(401);
    const res = await post('/cert/guest-names', { competition: COMP });
    expect(res.status).toBe(200);
    expect(sent[0]?.fn).toBe('guest_names');
    expect(sent[0]?.auth).toMatch(/^Bearer .+\..+\.sig$/);
    expect(await res.json()).toEqual({
      names: [
        { team, seat: 1, name: 'Lindiwe Mokoena' },
        { team, seat: 2, name: null }
      ],
      coaches: [{ team, name: 'Thabo Nkosi' }]
    });
  });
});
