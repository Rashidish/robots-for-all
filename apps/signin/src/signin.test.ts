import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Env, handle, type RateLimiter } from './handler';
import { learnerToken, SESSION_SECONDS } from './jwt';
import { checkPin, hashPin, validPin } from './pin';

const LEARNER = '11111111-1111-4111-8111-111111111111';
const NOW = 1_800_000_000_000;
const SECRET = 'super-secret-jwt-signing-key-for-tests-only';
const CARD = 'ab'.repeat(32);
const CARD_HASH = createHash('sha256').update(CARD).digest('hex');
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_SERVICE_KEY: 'service',
  SUPABASE_JWT_SECRET: SECRET
};

let row: Record<string, unknown>;
let calls: { fn: string; body: Record<string, unknown> }[];
let failures: number;
let deviceFails = false;

const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const fn = /\/rpc\/(\w+)$/.exec(String(input))?.[1] ?? '';
  const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
  calls.push({ fn, body });
  switch (fn) {
    case 'sign_in_roster':
      return Response.json([{ learner_id: LEARNER, nickname: 'Thandi R', avatar: 'rocket' }]);
    case 'learner_for_sign_in':
      return Response.json(body['p_learner'] === LEARNER ? [row] : []);
    case 'choose_learner_pin':
      if (row['pin_hash'] !== null) return Response.json(false);
      row['pin_hash'] = body['p_hash'];
      return Response.json(true);
    case 'learner_for_robot_sign_in':
      return Response.json(
        String(body['p_robot_name']).toLowerCase() === 'rhino-4721' ? [row] : []
      );
    case 'learner_for_picture_sign_in':
      return Response.json(
        String(body['p_picture_name']).toLowerCase() === 'owl-frog-0042' ? [row] : []
      );
    case 'card_for_sign_in':
      return Response.json(body['p_hash'] === CARD_HASH ? [{ ...row, learner_id: LEARNER }] : []);
    case 'guardian_learner_session': {
      const auth = new Headers(init?.headers).get('authorization') ?? '';
      if (!auth.includes('parent'))
        return new Response('{"message":"only the parent"}', { status: 400 });
      return Response.json([{ ...row, learner_id: LEARNER }]);
    }
    case 'learner_device_seen':
      if (deviceFails) return new Response('{}', { status: 500 });
      return Response.json(true);
    case 'forgot_learner_pin':
      return Response.json(true);
    case 'count_learner_sign_in_failure':
      return new Response(null, { status: 204 });
    case 'record_pin_attempt':
      if (body['p_ok']) failures = 0;
      else failures += 1;
      return Response.json(failures < 5);
    default:
      return new Response('{}', { status: 404 });
  }
}) as typeof fetch;

const post = (path: string, body: unknown, e: Env = env) =>
  handle(
    new Request(`https://robotsforall.org.za${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.7' },
      body: JSON.stringify(body)
    }),
    e,
    { fetch: fakeFetch, now: () => NOW }
  );

const claims = (token: string) =>
  JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as Record<
    string,
    unknown
  >;

beforeEach(() => {
  calls = [];
  failures = 0;
  deviceFails = false;
  row = {
    learner_id: LEARNER,
    nickname: 'Thandi R',
    avatar: 'rocket',
    pin_hash: null,
    locked_until: null,
    session_version: 3
  };
});

describe('picture PINs', () => {
  it('accepts exactly 4 pictures of 9', () => {
    expect(validPin([0, 8, 3, 3])).toBe(true);
    for (const bad of [[0, 1, 2], [0, 1, 2, 9], [0, 1, 2, -1], [0, 1, 2, 1.5], '0123', null]) {
      expect(validPin(bad)).toBe(false);
    }
  });

  it('hashes with a salt, bound to the learner', async () => {
    const a = await hashPin([1, 2, 3, 4], LEARNER);
    expect(a).not.toBe(await hashPin([1, 2, 3, 4], LEARNER));
    expect(a).not.toContain('1234');
    expect(await checkPin([1, 2, 3, 4], LEARNER, a)).toBe(true);
    expect(await checkPin([1, 2, 3, 5], LEARNER, a)).toBe(false);
    expect(await checkPin([1, 2, 3, 4], '22222222-2222-4222-8222-222222222222', a)).toBe(false);
  });
});

describe('the learner session', () => {
  it('is a 30-day token for one learner, accepted by the database, and nothing else', async () => {
    const { token, expiresAt } = await learnerToken(SECRET, LEARNER, 3, NOW / 1000);
    expect(expiresAt).toBe(NOW / 1000 + SESSION_SECONDS);
    expect(claims(token)).toEqual({
      role: 'authenticated',
      aud: 'authenticated',
      iss: 'robotsforall-signin',
      kind: 'learner',
      learner_id: LEARNER,
      sv: 3,
      iat: NOW / 1000,
      exp: expiresAt
    });
    // Signed with the secret: checkable with Web Crypto, as Supabase does.
    const [h, b, s] = token.split('.');
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    expect(
      await crypto.subtle.verify(
        'HMAC',
        key,
        Buffer.from(s ?? '', 'base64url'),
        new TextEncoder().encode(`${h}.${b}`)
      )
    ).toBe(true);
  });
});

describe('the sign-in service', () => {
  it('lists the class by nickname and picture', async () => {
    const res = await post('/signin/roster', { class_code: 'bcd fgh' });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({
      learners: [{ learner_id: LEARNER, nickname: 'Thandi R', avatar: 'rocket' }]
    });
    expect(calls[0]?.body).toEqual({ p_class_code: 'bcdfgh' });
    expect((await post('/signin/roster', { class_code: 'AEIOU1' })).status).toBe(400);
  });

  it('first time: the learner chooses a PIN, then signs in with it', async () => {
    const first = await post('/signin/pin', {
      class_code: 'BCDFGH',
      learner: LEARNER,
      pin: [1, 2, 3, 4]
    });
    expect(first.status).toBe(409);
    const chose = await post('/signin/pin', {
      class_code: 'BCDFGH',
      learner: LEARNER,
      pin: [1, 2, 3, 4],
      choose: true
    });
    expect(chose.status).toBe(200);
    const body = (await chose.json()) as { token: string; learner: unknown };
    expect(claims(body.token)['sv']).toBe(3);
    expect(body.learner).toEqual({ id: LEARNER, nickname: 'Thandi R', avatar: 'rocket' });
    expect(String(row['pin_hash'])).toMatch(/^pbkdf2\$/);
    const again = await post('/signin/pin', {
      class_code: 'BCDFGH',
      learner: LEARNER,
      pin: [1, 2, 3, 4]
    });
    expect(again.status).toBe(200);
  });

  it('a wrong PIN is refused; the fifth locks the learner', async () => {
    row['pin_hash'] = await hashPin([1, 2, 3, 4], LEARNER);
    for (let i = 0; i < 4; i++) {
      expect(
        (await post('/signin/pin', { class_code: 'BCDFGH', learner: LEARNER, pin: [4, 3, 2, 1] }))
          .status
      ).toBe(401);
    }
    expect(
      (await post('/signin/pin', { class_code: 'BCDFGH', learner: LEARNER, pin: [4, 3, 2, 1] }))
        .status
    ).toBe(423);
    // While the database says locked, even the right PIN waits.
    row['locked_until'] = new Date(NOW + 60_000).toISOString();
    expect(
      (await post('/signin/pin', { class_code: 'BCDFGH', learner: LEARNER, pin: [1, 2, 3, 4] }))
        .status
    ).toBe(423);
  });

  it('refuses a learner who is not on this class’s roster, bad input and other methods', async () => {
    expect(
      (
        await post('/signin/pin', {
          class_code: 'BCDFGH',
          learner: '99999999-9999-4999-8999-999999999999',
          pin: [1, 2, 3, 4]
        })
      ).status
    ).toBe(404);
    expect(
      (await post('/signin/pin', { class_code: 'BCDFGH', learner: LEARNER, pin: [1, 2] })).status
    ).toBe(400);
    const get = await handle(new Request('https://robotsforall.org.za/signin/roster'), env, {
      fetch: fakeFetch,
      now: () => NOW
    });
    expect(get.status).toBe(405);
  });

  it('rate-limits by address and by class', async () => {
    const seen: string[] = [];
    const full: RateLimiter = {
      limit: async ({ key }) => {
        seen.push(key);
        return { success: !key.startsWith('c:') };
      }
    };
    const res = await post(
      '/signin/roster',
      { class_code: 'bcdfgh' },
      { ...env, BY_ADDRESS: full, BY_CLASS: full }
    );
    expect(res.status).toBe(429);
    expect(seen).toEqual(['a:198.51.100.7', 'c:BCDFGH']);
    expect(calls).toEqual([]);
  });

  it('signs a learner in with a live QR card; anything else is refused', async () => {
    const res = await post('/signin/card', { secret: CARD });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { token: string; learner: { nickname: string } };
    expect(claims(body.token)['learner_id']).toBe(LEARNER);
    expect(body.learner.nickname).toBe('Thandi R');
    expect((await post('/signin/card', { secret: 'cd'.repeat(32) })).status).toBe(404);
    expect((await post('/signin/card', { secret: 'short' })).status).toBe(400);
  });

  it('counts a signed-in learner by the request area, and signs in even if counting fails', async () => {
    // Impact reporting IR-31 (migration 0343): the area Cloudflare gives, never the address.
    const request = new Request('https://robotsforall.org.za/signin/card', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.7' },
      body: JSON.stringify({ secret: CARD })
    });
    Object.defineProperty(request, 'cf', {
      value: { country: 'ZA', region: 'Gauteng', city: 'Soweto', latitude: '-26.2' }
    });
    const res = await handle(request, env, { fetch: fakeFetch, now: () => NOW });
    expect(res.status).toBe(200);
    expect(calls.find((c) => c.fn === 'count_learner_place')?.body).toEqual({
      p_learner: LEARNER,
      p_area: { country: 'ZA', region: 'Gauteng', city: 'Soweto' }
    });
    // Without an area (local runs, tests) nothing is sent.
    calls = [];
    expect((await post('/signin/card', { secret: CARD })).status).toBe(200);
    expect(calls.some((c) => c.fn === 'count_learner_place')).toBe(false);
  });

  it('"Learn as <child>": with the parent’s own session, for their own child only', async () => {
    const as = (token: string | null, e: Env = { ...env, SUPABASE_ANON_KEY: 'anon' }) =>
      handle(
        new Request('https://robotsforall.org.za/signin/as', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(token ? { authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify({ learner: LEARNER })
        }),
        e,
        { fetch: fakeFetch, now: () => NOW }
      );
    const ok = await as('a.parent.token');
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { token: string };
    expect(claims(body.token)).toMatchObject({ kind: 'learner', learner_id: LEARNER, sv: 3 });
    expect((await as('a.stranger.token')).status).toBe(403);
    expect((await as(null)).status).toBe(401);
  });

  it('signs in with a robot name and the picture PIN; never sets a first PIN (AP-c1)', async () => {
    const pin = [1, 2, 3, 4];
    // No PIN yet: chosen with the class code first.
    expect((await post('/signin/robot', { robot_name: 'Rhino-4721', pin })).status).toBe(409);
    expect(calls.some((c) => c.fn === 'choose_learner_pin')).toBe(false);
    row['pin_hash'] = await hashPin(pin, LEARNER);
    const res = await post('/signin/robot', { robot_name: ' rhino-4721 ', pin });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { token: string; learner: { id: string } };
    expect(body.learner.id).toBe(LEARNER);
    expect(claims(body.token)['learner_id']).toBe(LEARNER);
    // A wrong PIN and an unknown name get the same answer.
    const wrong = await post('/signin/robot', { robot_name: 'Rhino-4721', pin: [4, 3, 2, 1] });
    const unknown = await post('/signin/robot', { robot_name: 'Zebra-0001', pin });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await unknown.json());
    // The unknown name is counted for the spike alert (AP-c3b), with nothing about who.
    const counted = calls.filter((c) => c.fn === 'count_learner_sign_in_failure');
    expect(counted).toEqual([{ fn: 'count_learner_sign_in_failure', body: {} }]);
    for (const bad of [{ robot_name: 'Rhino', pin }, { robot_name: 'Rhino-4721', pin: [1] }, {}])
      expect((await post('/signin/robot', bad)).status).toBe(400);
  });

  it('locks a robot-name sign-in after five wrong PINs, and rate-limits by name', async () => {
    row['pin_hash'] = await hashPin([1, 2, 3, 4], LEARNER);
    const statuses: number[] = [];
    for (let i = 0; i < 5; i += 1)
      statuses.push(
        (await post('/signin/robot', { robot_name: 'Rhino-4721', pin: [0, 0, 0, 0] })).status
      );
    expect(statuses).toEqual([401, 401, 401, 401, 423]);
    const keys: string[] = [];
    const limiter: RateLimiter = {
      limit: ({ key }) => {
        keys.push(key);
        return Promise.resolve({ success: !key.startsWith('r:') });
      }
    };
    const limited = await post(
      '/signin/robot',
      { robot_name: 'Rhino-4721', pin: [1, 2, 3, 4] },
      { ...env, BY_ADDRESS: limiter, BY_CLASS: limiter }
    );
    expect(limited.status).toBe(429);
    expect(keys).toContain('r:rhino-4721');
  });

  it('signs a Junior learner in with a picture name and the picture PIN (AP-c2)', async () => {
    const pin = [1, 2, 3, 4];
    expect((await post('/signin/pictures', { picture_name: 'owl-frog-0042', pin })).status).toBe(
      409
    );
    row['pin_hash'] = await hashPin(pin, LEARNER);
    const res = await post('/signin/pictures', { picture_name: 'owl-frog-0042', pin });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { token: string };
    expect(claims(body.token)['learner_id']).toBe(LEARNER);
    const wrong = await post('/signin/pictures', {
      picture_name: 'owl-frog-0042',
      pin: [0, 0, 0, 0]
    });
    const unknown = await post('/signin/pictures', { picture_name: 'owl-dog-0042', pin });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await unknown.json());
    for (const bad of [
      { picture_name: 'owl-0042', pin },
      { picture_name: 'Rhino-4721', pin },
      { robot_name: 'owl-frog-0042', pin }
    ])
      expect((await post('/signin/pictures', bad)).status).toBe(400);
    const keys: string[] = [];
    const limiter: RateLimiter = {
      limit: ({ key }) => {
        keys.push(key);
        return Promise.resolve({ success: !key.startsWith('p:') });
      }
    };
    const limited = await post(
      '/signin/pictures',
      { picture_name: 'owl-frog-0042', pin },
      { ...env, BY_ADDRESS: limiter, BY_CLASS: limiter }
    );
    expect(limited.status).toBe(429);
    expect(keys).toContain('p:owl-frog-0042');
  });

  it("records the phone's device by hash only, and tells nobody when it sent none (AP-c3a)", async () => {
    const DEVICE = '0123456789abcdef0123456789abcdef';
    row['pin_hash'] = await hashPin([1, 2, 3, 4], LEARNER);
    const ok = await post('/signin/robot', {
      robot_name: 'Rhino-4721',
      pin: [1, 2, 3, 4],
      device: DEVICE
    });
    expect(ok.status).toBe(200);
    const seen = calls.find((c) => c.fn === 'learner_device_seen');
    expect(seen?.body).toEqual({
      p_learner: LEARNER,
      p_device_hash: createHash('sha256').update(`device:${DEVICE}`).digest('hex')
    });
    expect(JSON.stringify(calls)).not.toContain(DEVICE);
    calls = [];
    await post('/signin/robot', {
      robot_name: 'Rhino-4721',
      pin: [1, 2, 3, 4],
      device: 'not-an-id'
    });
    await post('/signin/card', { secret: CARD });
    expect(calls.map((c) => c.fn)).not.toContain('learner_device_seen');
  });

  it('signs in even when the device notice fails (AP-c3a)', async () => {
    deviceFails = true;
    const res = await post('/signin/card', { secret: CARD, device: 'ab'.repeat(16) });
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.fn)).toContain('learner_device_seen');
    const { token } = (await res.json()) as { token: string };
    expect(claims(token)).not.toHaveProperty('dv');
  });

  it("puts the recorded device's hash in the session, never the id (AP-d1)", async () => {
    const DEVICE = 'fe'.repeat(16);
    const res = await post('/signin/card', { secret: CARD, device: DEVICE });
    const { token } = (await res.json()) as { token: string };
    expect(claims(token)['dv']).toBe(createHash('sha256').update(`device:${DEVICE}`).digest('hex'));
    expect(token).not.toContain(DEVICE);
    const none = (await (await post('/signin/card', { secret: CARD })).json()) as {
      token: string;
    };
    expect(claims(none.token)).not.toHaveProperty('dv');
  });

  it('rate-limits by device, before asking the database (AP-c3a)', async () => {
    const keys: string[] = [];
    const byDevice: RateLimiter = {
      limit: async ({ key }) => {
        keys.push(key);
        return { success: false };
      }
    };
    const device = 'cd'.repeat(16);
    for (const [path, body] of [
      ['/signin/roster', { class_code: 'bcdfgh', device }],
      ['/signin/robot', { robot_name: 'Rhino-4721', pin: [1, 2, 3, 4], device }],
      ['/signin/card', { secret: CARD, device }]
    ] as const) {
      expect((await post(path, body, { ...env, BY_DEVICE: byDevice })).status).toBe(429);
    }
    expect(keys).toEqual([`d:${device}`, `d:${device}`, `d:${device}`]);
    expect(calls).toEqual([]);
    // A phone that sends no id is limited by address and name only.
    expect(
      (await post('/signin/roster', { class_code: 'bcdfgh' }, { ...env, BY_DEVICE: byDevice }))
        .status
    ).toBe(200);
  });

  it('I forgot: finds the learner as a sign-in does and tells their adults (AP-c4)', async () => {
    const asked = () => calls.filter((c) => c.fn === 'forgot_learner_pin').map((c) => c.body);
    const byCode = await post('/signin/forgot', { class_code: 'bcdfgh', learner: LEARNER });
    expect(byCode.status).toBe(202);
    expect(asked()).toEqual([{ p_learner: LEARNER }]);
    expect((await post('/signin/forgot', { robot_name: 'Rhino-4721' })).status).toBe(202);
    expect((await post('/signin/forgot', { picture_name: 'owl-frog-0042' })).status).toBe(202);
    expect(asked()).toHaveLength(3);
    // Nobody found: the same answer, and nobody is told.
    const unknown = await post('/signin/forgot', { robot_name: 'Zebra-0001' });
    expect(unknown.status).toBe(202);
    expect(await unknown.json()).toEqual(await byCode.json());
    expect(asked()).toHaveLength(3);
    for (const bad of [{}, { robot_name: 'Rhino' }, { class_code: 'bcdfgh', learner: 'x' }])
      expect((await post('/signin/forgot', bad)).status).toBe(400);
  });

  it('I forgot is rate-limited like a sign-in', async () => {
    const no: RateLimiter = { limit: () => Promise.resolve({ success: false }) };
    const res = await post(
      '/signin/forgot',
      { robot_name: 'Rhino-4721' },
      { ...env, BY_ADDRESS: no }
    );
    expect(res.status).toBe(429);
    expect(calls.some((c) => c.fn === 'forgot_learner_pin')).toBe(false);
  });
});
