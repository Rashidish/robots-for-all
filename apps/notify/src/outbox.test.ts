// The Outbox (OB-3, OB-a1): what a person sent goes as they approved it, from the kind's address with
// its own Reply-To, and never with a tracking pixel or a redirecting link (acceptance 3).
import { describe, expect, it } from 'vitest';
import { buildMessage, type Email } from './email';
import { type Env, sendOutboxMail } from './handler';
import {
  hasTracking,
  type OutboxDue,
  outboxEmail,
  outboxTokenOf,
  receiveOutboxReply
} from './outbox';

const env: Env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 'service' };
const row: OutboxDue = {
  id: 'o1',
  to: 'maker@studio.example.org',
  subject: 'Your design is now a lesson',
  text: 'Thank you.\nSee it at https://robotsforall.org.za/open-designs/register/',
  from: 'designs@robotsforall.org.za',
  from_name: 'Robots For All designs',
  reply_to: 'outbox+0123456789abcdef0123456789abcdef@robotsforall.co.za'
};
const cfg = { from: 'info@robotsforall.org.za', fromName: 'Robots For All' };

describe('Outbox emails (OB-3)', () => {
  it('goes from the kind’s address with its own Reply-To, the text unchanged', () => {
    const m = outboxEmail(row) as Email;
    const msg = buildMessage(cfg, m, 'id-1');
    expect(msg).toContain('From: "Robots For All designs" <designs@robotsforall.org.za>\r\n');
    expect(msg).toContain(`Reply-To: ${row.reply_to}\r\n`);
    expect(m.text).toBe(row.text);
  });

  it('never shows a From outside our own domain, nor a Reply-To that isn’t an Outbox one', () => {
    const m = outboxEmail({
      ...row,
      from: 'designs@elsewhere.example.org',
      reply_to: 'someone@elsewhere.example.org'
    }) as Email;
    const msg = buildMessage(cfg, m, 'id-2');
    expect(msg).toContain('From: "Robots For All" <info@robotsforall.org.za>\r\n');
    expect(msg).not.toContain('Reply-To');
    // EMAIL-ROUTE: robotsforall.co.za or a subdomain, or a subdomain of the main domain; never the
    // main domain itself or a look-alike.
    const token = 'cd'.repeat(16); // a reply address's 32 hex characters (not a secret)
    const replyTo = (domain: string) =>
      (outboxEmail({ ...row, reply_to: `outbox+${token}@${domain}` }) as Email).headers?.[
        'Reply-To'
      ];
    for (const fine of [
      'robotsforall.co.za',
      'replies.robotsforall.co.za',
      'mail.robotsforall.org.za'
    ])
      expect(replyTo(fine)).toBe(`outbox+${token}@${fine}`);
    for (const wrong of [
      'robotsforall.org.za',
      'evilrobotsforall.co.za',
      'robotsforall.co.za.example.org'
    ])
      expect(replyTo(wrong)).toBeUndefined();
  });

  it('refuses tracking pixels, HTML and tracked or redirecting links (acceptance 3)', () => {
    for (const text of [
      '<img src="https://robotsforall.org.za/p.gif">',
      'https://robotsforall.org.za/?utm_source=outbox',
      'https://robotsforall.org.za/go?url=https://example.org',
      'https://bit.ly/x1',
      'https://click.mail.example.com/abc'
    ]) {
      expect(hasTracking(text)).toBe(true);
      expect(outboxEmail({ ...row, text })).toBeNull();
    }
    expect(hasTracking(row.text)).toBe(false);
  });

  it('marks an email sent only once it went, and never hands over a tracked one', async () => {
    const calls: { fn: string; body: unknown }[] = [];
    const rows = [row, { ...row, id: 'o2', text: 'https://bit.ly/x1' }];
    const fetch = (async (url: string, init?: RequestInit) => {
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(fn === 'ob_mail_due' ? JSON.stringify(rows) : '', { status: 200 });
    }) as typeof globalThis.fetch;
    expect(
      await sendOutboxMail(env, {
        fetch,
        email: () => Promise.resolve({ ok: false, error: 'down', final: false })
      })
    ).toBe(0);
    expect(calls.map((c) => c.fn)).toEqual(['ob_mail_due']);
    const sent: string[] = [];
    const n = await sendOutboxMail(env, {
      fetch,
      email: (m) => {
        sent.push(m.text);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(sent).toEqual([row.text]);
    expect(calls.filter((c) => c.fn === 'ob_mail_sent').map((c) => c.body)).toEqual([
      { p_id: 'o1', p_provider_id: null }
    ]);
  });
});

describe('Outbox replies (OB-5, OB-5b)', () => {
  const PASS =
    'mx.cloudflare.net; dkim=pass header.d=acme.example.org; spf=pass smtp.mailfrom=acme.example.org';
  const TOKEN = 'ab'.repeat(16); // a reply address's 32 hex characters (not a secret)
  const RAW = [
    'From: Grants <grants@acme.example.org>',
    'Subject: Re: Our proposal',
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="b1"',
    '',
    '--b1',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Yes, let us talk on Monday.',
    '--b1',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<p>Yes, <b>let us</b> talk on Monday.</p><img src="https://t.example.org/p.gif">',
    '--b1--',
    ''
  ].join('\r\n');
  const mail = (o: { auth?: string; raw?: string; size?: number } = {}) => {
    const seen = { rejected: '' };
    const raw = o.raw ?? RAW;
    return {
      seen,
      message: {
        from: 'Grants@acme.example.org',
        to: `outbox+${TOKEN}@robotsforall.co.za`,
        headers: new Headers({
          'authentication-results': o.auth ?? PASS,
          subject: 'Re: Our proposal'
        }),
        rawSize: o.size ?? raw.length,
        raw: new Response(raw).body as ReadableStream<Uint8Array>,
        setReject(reason: string) {
          seen.rejected = reason;
        }
      }
    };
  };

  it('knows the outbox address, with its token or without one', () => {
    expect(outboxTokenOf(`outbox+${TOKEN}@robotsforall.co.za`)).toBe(TOKEN);
    expect(outboxTokenOf('<Outbox@robotsforall.co.za>')).toBe('');
    expect(outboxTokenOf('outbox+nonsense@robotsforall.co.za')).toBe('');
    expect(outboxTokenOf('funding@robotsforall.co.za')).toBeNull();
    expect(outboxTokenOf(undefined)).toBeNull();
  });

  it('files the plain text of a checked reply with its token', async () => {
    const filed: unknown[] = [];
    const { message, seen } = mail();
    const r = await receiveOutboxReply(message, TOKEN, (...a) => {
      filed.push(a);
      return Promise.resolve('filed');
    });
    expect(r).toBe('filed');
    expect(seen.rejected).toBe('');
    expect(filed).toEqual([
      [TOKEN, 'grants@acme.example.org', 'Re: Our proposal', 'Yes, let us talk on Monday.']
    ]);
  });

  it('makes HTML plain, and refuses mail that failed DKIM and SPF or is too big', async () => {
    const htmlOnly = RAW.replace(
      /--b1\r\nContent-Type: text\/plain[\s\S]*?(?=--b1\r\nContent-Type: text\/html)/,
      ''
    );
    const bodies: string[] = [];
    await receiveOutboxReply(mail({ raw: htmlOnly }).message, '', (_t, _f, _s, b) => {
      bodies.push(b);
      return Promise.resolve('unmatched');
    });
    expect(bodies).toEqual(['Yes, let us talk on Monday.']);
    for (const o of [{ auth: 'mx; dkim=fail; spf=pass' }, { size: 2 * 1024 * 1024 }]) {
      const { message, seen } = mail(o);
      expect(await receiveOutboxReply(message, TOKEN, () => Promise.resolve('filed'))).toBe(
        'refused'
      );
      expect(seen.rejected).toBe('Not accepted');
    }
  });

  it('turns away unmatched mail over the day’s cap, and asks again when the database is down', async () => {
    const a = mail();
    expect(await receiveOutboxReply(a.message, '', () => Promise.resolve('not kept'))).toBe(
      'not kept'
    );
    expect(a.seen.rejected).toBe('Not accepted');
    const b = mail();
    expect(
      await receiveOutboxReply(b.message, TOKEN, () => Promise.reject(new Error('down')))
    ).toBe('not kept');
    expect(b.seen.rejected).toBe('Try again later');
  });
});
