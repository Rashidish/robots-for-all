// FP-2: new foundation page enquiries emailed to the owner's chosen address.
import { describe, expect, it } from 'vitest';
import { type EnquiryDue, enquiryEmail } from './enquiry';
import { type Env, sendEnquiryMail } from './handler';

const env: Env = {
  SUPABASE_URL: 'https://db.test',
  SUPABASE_SERVICE_KEY: 'service',
  SITE_URL: 'https://robotsforall.org.za'
};

const row: EnquiryDue = {
  id: 'e1',
  email: 'partners@example.org',
  organisation: 'Hope\r\nBcc: x@evil.test Foundation',
  contact_name: 'Lindiwe',
  contact: 'grants@example.org',
  province: 'KZN',
  centres: 12,
  message: 'We run six centres.\r\nCan we talk?',
  created_at: '2026-12-21T08:00:00Z'
};

describe('enquiry emails (FP-2)', () => {
  it('holds the form in plain text, with a one-line subject and a back-office link', () => {
    const m = enquiryEmail(row, 'https://admin.robotsforall.org.za/');
    expect(m.subject).toBe(
      'New enquiry from the foundation page: Hope Bcc: x@evil.test Foundation'
    );
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.text).toContain('Contact: Lindiwe');
    expect(m.text).toContain('Email or phone: grants@example.org');
    expect(m.text).toContain('Province: KwaZulu-Natal');
    expect(m.text).toContain('Centres: 12');
    expect(m.text).toContain('Message:\nWe run six centres.\nCan we talk?');
    expect(m.text).toContain('10:00 (South Africa)');
    expect(m.text).toContain('https://admin.robotsforall.org.za/enquiries/');
    expect(m.text).not.toContain('\r');
  });

  it('says so when there is no message', () => {
    expect(enquiryEmail({ ...row, message: '  ' }, 'https://a.test').text).toContain('No message.');
  });

  it('marks an enquiry mailed only once the email went', async () => {
    const calls: { fn: string; body: unknown }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(fn === 'partner_enquiry_mail_due' ? JSON.stringify([row]) : '', {
        status: 200
      });
    }) as typeof globalThis.fetch;
    const failed = await sendEnquiryMail(env, {
      fetch,
      email: () => Promise.resolve({ ok: false, error: 'down', final: false })
    });
    expect(failed).toBe(0);
    expect(calls.map((c) => c.fn)).toEqual(['partner_enquiry_mail_due']);
    const sent: string[] = [];
    const n = await sendEnquiryMail(env, {
      fetch,
      email: (m) => {
        sent.push(m.to);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(sent).toEqual(['partners@example.org']);
    expect(calls.at(-1)).toEqual({ fn: 'partner_enquiry_mailed', body: { p_id: 'e1' } });
  });
});
