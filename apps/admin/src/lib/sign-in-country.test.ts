import { describe, expect, it } from 'vitest';
import { signInCountry } from './sign-in-country';

const req = (headers: Record<string, string> = {}, cf?: Record<string, unknown>) => {
  const r = new Request('https://admin.example/mfa/', { headers });
  if (cf) Object.defineProperty(r, 'cf', { value: cf });
  return r;
};

describe('signInCountry (RS-b2b)', () => {
  it("reads Cloudflare's country from the request first, then the header", () => {
    expect(signInCountry(req({ 'cf-ipcountry': 'NA' }, { country: 'ZA' }))).toBe('ZA');
    expect(signInCountry(req({ 'cf-ipcountry': 'za' }))).toBe('ZA');
    expect(signInCountry(req({ 'cf-ipcountry': 'T1' }))).toBe('T1');
  });

  it('nothing when there is no country or it is not a code', () => {
    expect(signInCountry(req())).toBeNull();
    expect(signInCountry(req({ 'cf-ipcountry': 'South Africa' }))).toBeNull();
    expect(signInCountry(req({}, { country: 42 }))).toBeNull();
  });
});
