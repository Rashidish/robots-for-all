// Hosts' own payment accounts (event builder EV-PAY-b): the keys checked, encrypted for one host
// and provider, and sent to the database only encrypted, for a signed-in admin.
import { describe, expect, it } from 'vitest';
import { type Env, handle } from './handler';
import { hostKey, openKeys, readHostKeys, sealKeys } from './host-keys';

const TOKEN = 'aaa.bbb.ccc';
const ORG = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const HOST_KEYS_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const PAYFAST = { provider: 'payfast', merchant_id: '10000100', merchant_key: '46f0cd694581a' };
// Made at run time: a key-shaped text written out would look like a real key to secret scanners.
const fakeKey = (kind: 'pk' | 'sk', mode: 'live' | 'test') =>
  [kind, mode, 'X'.repeat(26)].join('_');
const PAYSTACK = {
  provider: 'paystack',
  public_key: fakeKey('pk', 'test'),
  secret_key: fakeKey('sk', 'test')
};

const env = (over: Partial<Env> = {}): Env => ({
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  HOST_KEYS_KEY,
  ...over
});

function db(answer: { status?: number; body: unknown } = { body: null }) {
  const calls: { fn: string; args: Record<string, unknown>; auth: string }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    if (url.endsWith('/auth/v1/user'))
      return auth === `Bearer ${TOKEN}`
        ? Response.json({ id: 'adult-1' })
        : new Response('{}', { status: 401 });
    calls.push({
      fn: url.split('/rpc/')[1] ?? '',
      args: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      auth
    });
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
  }) as typeof fetch;
  return { calls, deps: { fetch: f } };
}

const post = (body: unknown, auth = true) =>
  new Request('https://robotsforall.org.za/shop/accounts/link', {
    method: 'POST',
    headers: auth ? { authorization: `Bearer ${TOKEN}` } : {},
    body: JSON.stringify(body)
  });

describe('reading a host’s keys', () => {
  it('PayFast and Paystack, each in its own shape; the test provider only when allowed', () => {
    expect(readHostKeys(PAYFAST, false)).toEqual({
      provider: 'payfast',
      account: '10000100',
      secrets: { merchant_key: '46f0cd694581a' }
    });
    expect(readHostKeys({ ...PAYFAST, passphrase: 'a long pass phrase' }, false)).toMatchObject({
      secrets: { passphrase: 'a long pass phrase' }
    });
    expect(readHostKeys({ ...PAYFAST, passphrase: 'short' }, false)).toEqual({
      error: 'the passphrase'
    });
    expect(readHostKeys({ ...PAYFAST, merchant_id: '12' }, false)).toEqual({
      error: 'the merchant ID'
    });
    expect(readHostKeys(PAYSTACK, false)).toMatchObject({
      provider: 'paystack',
      account: PAYSTACK.public_key,
      secrets: { secret_key: PAYSTACK.secret_key }
    });
    expect(readHostKeys({ ...PAYSTACK, secret_key: fakeKey('sk', 'live') }, false)).toEqual({
      error: 'the keys do not match'
    });
    expect(readHostKeys({ ...PAYSTACK, secret_key: 'nope' }, false)).toEqual({
      error: 'the secret key'
    });
    expect(readHostKeys({ provider: 'test', account: 'acct_1' }, false)).toEqual({
      error: 'choose PayFast or Paystack'
    });
    expect(readHostKeys({ provider: 'test', account: 'acct_1' }, true)).toMatchObject({
      provider: 'test'
    });
  });

  it('sealed for one host and provider: opened only with the same key, host and provider', async () => {
    const key = await hostKey(HOST_KEYS_KEY);
    if (!key) throw new Error('no key');
    const sealed = await sealKeys(key, ORG, 'payfast', { merchant_key: '46f0cd694581a' });
    expect(sealed.iv).toMatch(/^[A-Za-z0-9+/]{16}$/);
    expect(sealed.ciphertext).not.toContain('46f0cd');
    expect(await openKeys(key, ORG, 'payfast', sealed)).toEqual({ merchant_key: '46f0cd694581a' });
    expect(await openKeys(key, OTHER, 'payfast', sealed)).toBeNull();
    expect(await openKeys(key, ORG, 'paystack', sealed)).toBeNull();
    const other = await hostKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(8))));
    if (!other) throw new Error('no key');
    expect(await openKeys(other, ORG, 'payfast', sealed)).toBeNull();
    // Two seals of the same keys differ (a fresh IV each time).
    const again = await sealKeys(key, ORG, 'payfast', { merchant_key: '46f0cd694581a' });
    expect(again.ciphertext).not.toBe(sealed.ciphertext);
    // A key that isn't 32 bytes is refused.
    expect(await hostKey(btoa('short'))).toBeNull();
    expect(await hostKey(undefined)).toBeNull();
  });
});

describe('POST /shop/accounts/link', () => {
  it('sends only the encrypted keys, as the shop service, naming the admin', async () => {
    const { calls, deps } = db();
    const res = await handle(post({ organisation: ORG, ...PAYFAST }), env(), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ linked: true, provider: 'payfast' });
    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call).toMatchObject({
      fn: 'shop_link_host_account',
      auth: 'Bearer service',
      args: {
        p_user: 'adult-1',
        p_org: ORG,
        p_provider: 'payfast',
        p_account: '10000100',
        p_key_version: 1
      }
    });
    expect(JSON.stringify(call)).not.toContain('46f0cd694581a');
    const key = await hostKey(HOST_KEYS_KEY);
    if (!key) throw new Error('no key');
    expect(
      await openKeys(key, ORG, 'payfast', {
        ciphertext: String(call?.args.p_ciphertext),
        iv: String(call?.args.p_iv)
      })
    ).toEqual({ merchant_key: '46f0cd694581a' });
  });

  it('refuses without a sign-in, the key, a good organisation or good keys; passes on the database’s no', async () => {
    const { calls, deps } = db();
    expect((await handle(post({ organisation: ORG, ...PAYFAST }, false), env(), deps)).status).toBe(
      401
    );
    expect(
      (await handle(post({ organisation: ORG, ...PAYFAST }), env({ HOST_KEYS_KEY: '' }), deps))
        .status
    ).toBe(503);
    expect((await handle(post({ organisation: 'x', ...PAYFAST }), env(), deps)).status).toBe(400);
    expect(
      (await handle(post({ organisation: ORG, provider: 'payfast' }), env(), deps)).status
    ).toBe(400);
    // The test provider only where it is the one configured.
    expect(
      (await handle(post({ organisation: ORG, provider: 'test', account: 'acct_1' }), env(), deps))
        .status
    ).toBe(400);
    expect(calls).toHaveLength(0);
    const no = db({
      status: 403,
      body: { message: "only the organisation's admin links its payment account" }
    });
    const res = await handle(post({ organisation: ORG, ...PAYSTACK }), env(), no.deps);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "only the organisation's admin links its payment account"
    });
    const test = db();
    expect(
      (
        await handle(
          post({ organisation: ORG, provider: 'test', account: 'acct_1' }),
          env({ PAY_PROVIDER: 'test', TEST_WEBHOOK_SECRET: 's'.repeat(40) }),
          test.deps
        )
      ).status
    ).toBe(200);
  });
});
