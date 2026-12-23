// Access and profile AP-b4b2a: keep-or-delete by WhatsApp for parents with only a phone number.
import { describe, expect, it } from 'vitest';
import { foundationExitBody } from './foundation-exit';
import { type Env, sendFoundationExitWhatsApp } from './handler';
import { GRAPH } from './whatsapp';

const env = {
  SUPABASE_URL: 'https://db.example.org',
  SUPABASE_SERVICE_KEY: 'service',
  WHATSAPP_TOKEN: 'token',
  WHATSAPP_PHONE_ID: '123',
  WHATSAPP_FOUNDATION_EXIT_TEMPLATE: 'foundation_exit',
  SITE_URL: 'https://robotsforall.org.za'
} as Env;

const first = {
  id: 'c1',
  user_id: 'a',
  phone: '+27821234567',
  foundation_name: 'Ubuntu\n Robotics   Trust',
  reminder: false
};
const due = [first, { ...first, id: 'c2', user_id: 'b', phone: '+27831234567', reminder: true }];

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
    const answer = fn === 'job_due' ? jobDue : fn === 'foundation_exit_whatsapp_due' ? due : null;
    return new Response(answer === null ? '' : JSON.stringify(answer), { status: 200 });
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

describe('keep-or-delete on WhatsApp (AP-b4b2a)', () => {
  it("sends the foundation's name on one line and the account link, no nickname or token", () => {
    expect(foundationExitBody(first, 'foundation_exit', 'https://robotsforall.org.za/')).toEqual({
      messaging_product: 'whatsapp',
      to: '27821234567',
      type: 'template',
      template: {
        name: 'foundation_exit',
        language: { code: 'en' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Ubuntu Robotics Trust' },
              { type: 'text', text: 'https://robotsforall.org.za/account/' }
            ]
          }
        ]
      }
    });
  });

  it('does nothing until the template is set, and asks nothing of the database', async () => {
    const f = fake();
    expect(
      await sendFoundationExitWhatsApp({ ...env, WHATSAPP_FOUNDATION_EXIT_TEMPLATE: '' }, f)
    ).toBe(0);
    expect(f.calls).toEqual([]);
  });

  it('runs once a day', async () => {
    const f = fake({}, false);
    expect(await sendFoundationExitWhatsApp(env, f)).toBe(0);
    expect(f.calls.map((c) => c.fn)).toEqual(['job_due']);
    expect(f.calls[0]?.body).toEqual({ p_name: 'foundation_exit_whatsapp', p_every: '23 hours' });
  });

  it('counts each message only once it went, per parent', async () => {
    const f = fake({ '27821234567': 400 });
    expect(await sendFoundationExitWhatsApp(env, f)).toBe(1);
    expect(f.calls.map((c) => c.fn)).toEqual([
      'job_due',
      'foundation_exit_whatsapp_due',
      'meta',
      'meta',
      'foundation_exit_whatsapp_sent'
    ]);
    expect(f.calls.at(-1)?.body).toEqual({ p_id: 'c2', p_user: 'b' });
  });

  it('stops the batch when Meta is busy', async () => {
    const f = fake({ '27821234567': 503 });
    expect(await sendFoundationExitWhatsApp(env, f)).toBe(0);
    expect(f.calls.map((c) => c.fn)).toEqual(['job_due', 'foundation_exit_whatsapp_due', 'meta']);
  });
});
