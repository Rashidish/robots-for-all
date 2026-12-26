import { describe, expect, it, vi } from 'vitest';
import { complete, type Enquiry, sendEnquiry } from './enquiry';

const good: Enquiry = {
  organisation: 'Hope Robotics Trust',
  contactName: 'Thandi',
  contact: 'thandi@example.org',
  province: 'GP',
  centres: 4,
  message: ''
};
const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('partner enquiries (foundation page §3)', () => {
  it('sends the fields signed out, with no cookie, to /db/', async () => {
    const post = reply(204, null);
    post.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await sendEnquiry({ ...good, organisation: '  Hope Robotics Trust ' }, post)).toBe(
      'sent'
    );
    const [url, init] = post.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/db/rest/v1/rpc/submit_partner_enquiry');
    expect(init.credentials).toBe('omit');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({
      p_organisation: 'Hope Robotics Trust',
      p_contact_name: 'Thandi',
      p_contact: 'thandi@example.org',
      p_province: 'GP',
      p_centres: 4,
      p_message: '',
      p_consent_version: '1.0'
    });
  });

  it('checks the fields before sending', async () => {
    const post = vi.fn();
    expect(complete(good)).toBe(true);
    expect(complete({ ...good, province: '' })).toBe(false);
    expect(complete({ ...good, centres: 0 })).toBe(false);
    expect(complete({ ...good, contact: 'a@b' })).toBe(false);
    expect(await sendEnquiry({ ...good, organisation: ' ' }, post)).toBe('bad');
    // No card numbers in free text (EV-PAY-e1).
    expect(await sendEnquiry({ ...good, message: 'Bill 4111 1111 1111 1111' }, post)).toBe('card');
    expect(post).not.toHaveBeenCalled();
  });

  it('says when enquiries are closed, limited or failed', async () => {
    expect(await sendEnquiry(good, reply(403, { message: 'enquiries are not open' }))).toBe(
      'closed'
    );
    expect(
      await sendEnquiry(
        good,
        reply(500, { message: 'too many enquiries just now: try again later' })
      )
    ).toBe('limit');
    expect(await sendEnquiry(good, reply(400, { message: 'violates check constraint' }))).toBe(
      'bad'
    );
    expect(await sendEnquiry(good, reply(502, {}))).toBe('failed');
    expect(
      await sendEnquiry(good, reply(400, { message: 'no card numbers: card details are only…' }))
    ).toBe('card');
    const offline = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await sendEnquiry(good, offline)).toBe('failed');
  });
});
