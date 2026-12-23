// Access and profile AP-b4b1: dormancy warnings by WhatsApp for adults with only a phone number.
import { describe, expect, it } from 'vitest';
import { dormantBody } from './dormancy';
import { type Env, sendDormancyWhatsApp } from './handler';
import { GRAPH } from './whatsapp';

const env = {
  SUPABASE_URL: 'https://db.example.org',
  SUPABASE_SERVICE_KEY: 'service',
  WHATSAPP_TOKEN: 'token',
  WHATSAPP_PHONE_ID: '123',
  WHATSAPP_ACCOUNT_DORMANT_TEMPLATE: 'account_dormant',
  SITE_URL: 'https://robotsforall.org.za'
} as Env;

const first = { user_id: 'a', months: 10, phone: '+27821234567' };
const due = [first, { user_id: 'b', months: 11, phone: '+27831234567' }];

/** A fake database and Meta: records each call; Meta answers with the given status per number. */
function fake(meta: Record<string, number> = {}, jobDue = true) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const fetch = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    if (String(url).startsWith(`${GRAPH}/`)) {
      calls.push({ fn: 'meta', body });
      const status = meta[String(body['to'])] ?? 200;
      return new Response(JSON.stringify(status === 200 ? { messages: [{ id: 'w1' }] } : {}), {
        status
      });
    }
    const fn = String(url).split('/rpc/')[1] ?? '';
    calls.push({ fn, body });
    const answer = fn === 'job_due' ? jobDue : fn === 'dormancy_whatsapp_due' ? due : null;
    return new Response(answer === null ? '' : JSON.stringify(answer), { status: 200 });
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

describe('dormancy warnings on WhatsApp (AP-b4b1)', () => {
  it('sends the template with the months and the account link, without "+"', () => {
    expect(dormantBody(first, 'account_dormant', 'https://robotsforall.org.za/')).toEqual({
      messaging_product: 'whatsapp',
      to: '27821234567',
      type: 'template',
      template: {
        name: 'account_dormant',
        language: { code: 'en' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: '10' },
              { type: 'text', text: 'https://robotsforall.org.za/account/' }
            ]
          }
        ]
      }
    });
  });

  it('does nothing until the template is set, and asks nothing of the database', async () => {
    const f = fake();
    expect(await sendDormancyWhatsApp({ ...env, WHATSAPP_ACCOUNT_DORMANT_TEMPLATE: '' }, f)).toBe(
      0
    );
    expect(f.calls).toEqual([]);
  });

  it('runs once a day', async () => {
    const f = fake({}, false);
    expect(await sendDormancyWhatsApp(env, f)).toBe(0);
    expect(f.calls.map((c) => c.fn)).toEqual(['job_due']);
    expect(f.calls[0]?.body).toEqual({ p_name: 'dormancy_whatsapp', p_every: '23 hours' });
  });

  it('counts each warning only once it went', async () => {
    const f = fake({ '27821234567': 400 });
    expect(await sendDormancyWhatsApp(env, f)).toBe(1);
    expect(f.calls.map((c) => c.fn)).toEqual([
      'job_due',
      'dormancy_whatsapp_due',
      'meta',
      'meta',
      'dormancy_notice_sent'
    ]);
    expect(f.calls.at(-1)?.body).toEqual({ p_user: 'b' });
  });

  it('stops the batch when Meta is busy', async () => {
    const f = fake({ '27821234567': 503 });
    expect(await sendDormancyWhatsApp(env, f)).toBe(0);
    expect(f.calls.map((c) => c.fn)).toEqual(['job_due', 'dormancy_whatsapp_due', 'meta']);
  });

  it('leaves numbers outside a test list alone', async () => {
    const f = fake();
    expect(
      await sendDormancyWhatsApp({ ...env, WHATSAPP_TEST_RECIPIENTS: '+27831234567' }, f)
    ).toBe(1);
    expect(f.calls.filter((c) => c.fn === 'meta').map((c) => c.body['to'])).toEqual([
      '27831234567'
    ]);
  });
});
