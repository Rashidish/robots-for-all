// The Outbox (OB-3, acceptance 3): sent from the kind's address with the person's own words, no
// tracking pixel or redirecting link, and only what a person queued, marked once it went.
import { describe, expect, it } from 'vitest';
import { buildMessage } from './email';
import { type Env, sendOutboxMail } from './handler';
import { type OutboxDue, outboxEmail, outboxTracking } from './outbox';

const row: OutboxDue = {
  id: '11111111-1111-4111-8111-111111111111',
  recipient: 'maker@example.org',
  from_address: 'designs@robotsforall.org.za',
  from_name: 'Robots For All designs',
  subject: 'Your paper robot',
  body: 'Thank you. Our lesson: https://robotsforall.org.za/lessons/p1-crank-01/'
};
const env = {
  SUPABASE_URL: 'https://db.example.org',
  SUPABASE_SERVICE_ROLE_KEY: 'k'
} as unknown as Env;
const cfg = { from: 'info@robotsforall.org.za', fromName: 'Robots For All' };
const decoded = (msg: string) => {
  const [head = '', body = ''] = msg.split('\r\n\r\n');
  return { head, body: atob(body.replace(/\r\n/g, '').replace(/\.$/, '')) };
};

describe('an Outbox email (OB-3)', () => {
  it('goes from the kind\u2019s address, replies to it, with the text as written', () => {
    const { head, body } = decoded(buildMessage(cfg, outboxEmail(row), 'id-1'));
    expect(head).toContain('From: "Robots For All designs" <designs@robotsforall.org.za>');
    expect(head).toContain('Reply-To: designs@robotsforall.org.za');
    expect(head).toContain('Content-Type: text/plain; charset=UTF-8');
    expect(body).toBe(row.body);
  });

  it('never sends from another domain', () => {
    const { head } = decoded(
      buildMessage(cfg, outboxEmail({ ...row, from_address: 'me@gmail.com' }), 'id-2')
    );
    expect(head).toContain('From: "Robots For All" <info@robotsforall.org.za>');
  });

  it('has no tracking pixel or redirecting link (acceptance 3)', () => {
    const { body } = decoded(buildMessage(cfg, outboxEmail(row), 'id-3'));
    expect(body).not.toMatch(/<img|<a |src=/i);
    expect(outboxTracking(body)).toBeNull();
    expect(outboxTracking('<img src="https://x.org/p.gif">')).toBe('html');
    expect(outboxTracking('https://x.org/?utm_source=mail')).toBe('tracking');
    expect(outboxTracking('https://t.example.org/c?u=https%3A%2F%2Fx.org')).toBe('redirect');
  });
});

describe('sending (OB-2)', () => {
  it('sends what a person queued, marks it once it went, and skips one with tracking', async () => {
    const calls: string[] = [];
    const bad = {
      ...row,
      id: '22222222-2222-4222-8222-222222222222',
      body: 'https://bit.ly/x?utm_source=a'
    };
    const fetch = (async (url: string) => {
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push(fn);
      return new Response(fn === 'ob_mail_due' ? JSON.stringify([bad, row]) : '{}', {
        status: 200
      });
    }) as typeof globalThis.fetch;
    const down = await sendOutboxMail(env, {
      fetch,
      email: () => Promise.resolve({ ok: false, error: 'down', final: false })
    });
    expect(down).toBe(0);
    expect(calls).toEqual(['ob_mail_due']);
    const sent: string[] = [];
    const n = await sendOutboxMail(env, {
      fetch,
      email: (m) => {
        sent.push(m.to);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(sent).toEqual(['maker@example.org']);
    expect(calls.filter((c) => c === 'ob_mail_sent')).toHaveLength(1);
  });
});
