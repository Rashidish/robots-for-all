import { describe, expect, it, vi } from 'vitest';
import { complete, type Interest, sendInterest } from './interest';

const good: Interest = {
  name: 'Thandi',
  organisation: 'Sizwe Primary',
  role: 'Deputy principal',
  email: 'thandi@example.org',
  kind: 'school',
  pilot: 'both',
  province: 'KZN',
  country: '',
  website: ''
};
const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('pilot interest (PI-2 to PI-4)', () => {
  it('sends the fields signed out, with no cookie, to /db/', async () => {
    const post = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await sendInterest({ ...good, name: '  Thandi ', country: 'ignored' }, post)).toBe(
      'sent'
    );
    const [url, init] = post.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/db/rest/v1/rpc/submit_pilot_interest');
    expect(init.credentials).toBe('omit');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({
      p_name: 'Thandi',
      p_organisation: 'Sizwe Primary',
      p_role: 'Deputy principal',
      p_email: 'thandi@example.org',
      p_kind: 'school',
      p_pilot: 'both',
      p_province: 'KZN',
      p_country: null,
      p_consent_version: '1.0',
      p_website: '',
      p_heard: null
    });
  });

  it('sends How you heard about us only when chosen, from the list (GE-9)', async () => {
    const post = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await sendInterest({ ...good, heard: 'linkedin' }, post)).toBe('sent');
    const [, init] = post.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ p_heard: 'linkedin' });
    expect(complete({ ...good, heard: '' })).toBe(true);
    expect(complete({ ...good, heard: 'utm_source=x' })).toBe(false);
  });

  it('checks the fields before sending, a country only from outside South Africa', async () => {
    const post = vi.fn();
    expect(complete(good)).toBe(true);
    expect(complete({ ...good, email: 'not an email' })).toBe(false);
    expect(complete({ ...good, kind: 'learner' })).toBe(false);
    expect(complete({ ...good, province: 'outside' })).toBe(false);
    expect(complete({ ...good, province: 'outside', country: 'Kenya' })).toBe(true);
    expect(await sendInterest({ ...good, role: '' }, post)).toBe('bad');
    expect(post).not.toHaveBeenCalled();
  });

  it('says why the database refused', async () => {
    expect(await sendInterest(good, reply(403, { message: 'pilot interest is not open' }))).toBe(
      'closed'
    );
    expect(
      await sendInterest(good, reply(400, { message: 'too many sent from this area just now' }))
    ).toBe('limit');
    expect(await sendInterest(good, reply(400, { message: 'violates check' }))).toBe('bad');
    expect(await sendInterest(good, reply(500, {}))).toBe('failed');
    const offline = vi.fn(async () => {
      throw new TypeError('offline');
    });
    expect(await sendInterest(good, offline)).toBe('failed');
  });
});
