import { describe, expect, it } from 'vitest';
import {
  CLEAR_REG_COOKIE,
  cookieValue,
  PASS_CALL,
  REG_SECONDS,
  regExpiry,
  registeredCookie,
  regValue,
  renewDue,
  setRegCookie,
  signedInBearer
} from './registered-cookie';

const KEY = 'k'.repeat(40);
const NOW = 1_800_000_000;
const ANON = 'anon.key.here';

const jwt = (payload: Record<string, unknown>): string =>
  `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.s`;

const req = (headers: Record<string, string> = {}): Request =>
  new Request('https://example.org/db/rest/v1/rpc/x', { method: 'POST', headers });

describe('the registered cookie (ADR-0032)', () => {
  it('holds only an expiry and a signature, and is trusted until it runs out', async () => {
    const { value, maxAge } = await regValue(KEY, NOW);
    expect(maxAge).toBe(REG_SECONDS);
    expect(value).toMatch(/^\d+\.[\w-]{43}$/);
    expect(await regExpiry(KEY, value, NOW + 10)).toBe(NOW + REG_SECONDS);
    expect(await regExpiry(KEY, value, NOW + REG_SECONDS)).toBeNull();
  });

  it('refuses another key, a changed expiry, a short key and junk', async () => {
    const { value } = await regValue(KEY, NOW);
    expect(await regExpiry('x'.repeat(40), value, NOW)).toBeNull();
    const [exp, sig] = value.split('.');
    expect(await regExpiry(KEY, `${Number(exp) + 1}.${sig}`, NOW)).toBeNull();
    expect(await regExpiry('short', value, NOW)).toBeNull();
    expect(await regExpiry(KEY, 'registered', NOW)).toBeNull();
    expect(await regExpiry(KEY, null, NOW)).toBeNull();
  });

  it('is renewed at most once a day', () => {
    expect(renewDue(null, NOW)).toBe(true);
    expect(renewDue(NOW + REG_SECONDS - 3600, NOW)).toBe(false);
    expect(renewDue(NOW + REG_SECONDS - 25 * 3600, NOW)).toBe(true);
  });

  it('is kept from page scripts, and read from a Cookie header', () => {
    expect(setRegCookie('v', 60)).toBe(
      'rfa_reg=v; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=Lax'
    );
    expect(CLEAR_REG_COOKIE).toContain('Max-Age=0');
    expect(cookieValue('a=1; rfa_reg=abc; b=2')).toBe('abc');
    expect(cookieValue('a=1')).toBeNull();
    expect(cookieValue(null)).toBeNull();
  });

  it("knows a signed-in person's token from the public key", () => {
    const live = jwt({ role: 'authenticated', exp: NOW + 60 });
    expect(signedInBearer(`Bearer ${live}`, ANON, NOW)).toBe(true);
    expect(signedInBearer(`Bearer ${ANON}`, ANON, NOW)).toBe(false);
    expect(signedInBearer(`Bearer ${jwt({ role: 'anon', exp: NOW + 60 })}`, ANON, NOW)).toBe(false);
    expect(
      signedInBearer(`Bearer ${jwt({ role: 'authenticated', exp: NOW - 1 })}`, ANON, NOW)
    ).toBe(false);
    expect(signedInBearer(null, ANON, NOW)).toBe(false);
  });
});

describe('when /db/ sets the cookie (ADR-0032)', () => {
  const base = {
    key: KEY,
    anonKey: ANON,
    status: 200,
    body: async () => '[]',
    nowSec: NOW
  };
  const signedIn = { authorization: `Bearer ${jwt({ role: 'authenticated', exp: NOW + 600 })}` };

  it('after a signed-in call the database answered', async () => {
    const c = await registeredCookie({ ...base, target: 'rest/v1/rpc/x', request: req(signedIn) });
    expect(c).toMatch(/^rfa_reg=\d+\.[\w-]{43}; Max-Age=1209600;/);
  });

  it('not for the public key, a refused call, sign-in itself or without a key', async () => {
    const target = 'rest/v1/rpc/x';
    expect(await registeredCookie({ ...base, target, request: req() })).toBeNull();
    expect(
      await registeredCookie({ ...base, target, status: 401, request: req(signedIn) })
    ).toBeNull();
    expect(
      await registeredCookie({ ...base, target: 'auth/v1/logout', request: req(signedIn) })
    ).toBeNull();
    expect(
      await registeredCookie({ ...base, key: undefined, target, request: req(signedIn) })
    ).toBeNull();
  });

  it('not again the same day', async () => {
    const { value } = await regValue(KEY, NOW - 3600);
    const c = await registeredCookie({
      ...base,
      target: 'rest/v1/rpc/x',
      request: req({ ...signedIn, cookie: `rfa_reg=${value}` })
    });
    expect(c).toBeNull();
  });

  it('for an evaluation pass until it ends, and away when the pass is refused', async () => {
    const ends = new Date((NOW + 3 * 86400) * 1000).toISOString();
    const open = await registeredCookie({
      ...base,
      target: PASS_CALL,
      request: req(),
      body: async () => JSON.stringify([{ holder: 'A', expires_at: ends }])
    });
    expect(open).toContain(`Max-Age=${3 * 86400}`);
    const { value } = await regValue(KEY, NOW);
    expect(
      await registeredCookie({
        ...base,
        target: PASS_CALL,
        request: req({ cookie: `rfa_reg=${value}` })
      })
    ).toBe(CLEAR_REG_COOKIE);
    expect(await registeredCookie({ ...base, target: PASS_CALL, request: req() })).toBeNull();
  });
});
