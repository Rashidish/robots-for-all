// Alert intake (RS-g4a; RS-27, RS-28): only Cloudflare's checked emails, read as data.
import { describe, expect, it } from 'vitest';
import {
  type AlertEmail,
  authenticated,
  classify,
  cleanSubject,
  domainOf,
  MAX_EMAIL_BYTES,
  MAX_WEBHOOK_BYTES,
  receiveAlertEmail,
  receiveAlertWebhook,
  sameSecret,
  SECURITY_SENDER,
  SECURITY_SUBJECT,
  WEBHOOK_SENDER,
  webhookSubject
} from './intake';

const PASS =
  'mx.cloudflare.net; dkim=pass header.d=cloudflare.com header.s=cf2024-1; dmarc=pass header.from=notify.cloudflare.com; spf=pass smtp.mailfrom=notify.cloudflare.com';

const mail = (
  over: { from?: string; to?: string; auth?: string; subject?: string; size?: number } = {}
) => {
  const seen = { rejected: '', forwarded: '' };
  const headers = new Headers();
  if (over.auth !== '') headers.set('authentication-results', over.auth ?? PASS);
  headers.set('subject', over.subject ?? 'Your Worker is failing');
  const message: AlertEmail = {
    from: over.from ?? 'noreply@notify.cloudflare.com',
    ...(over.to ? { to: over.to } : {}),
    headers,
    rawSize: over.size ?? 4000,
    setReject: (r) => {
      seen.rejected = r;
    },
    forward: (to) => {
      seen.forwarded = to;
      return Promise.resolve();
    }
  };
  return { message, seen };
};

describe('checks', () => {
  it('reads the sender domain', () => {
    expect(domainOf('Cloudflare <noreply@Notify.Cloudflare.com>')).toBe('notify.cloudflare.com');
    expect(domainOf('nobody')).toBe('');
  });

  it('needs DKIM for the sender domain (or its parent) and SPF', () => {
    const h = (v: string) => new Headers({ 'authentication-results': v });
    expect(authenticated(h(PASS), 'notify.cloudflare.com')).toBe(true);
    expect(authenticated(h(PASS.replace('dkim=pass', 'dkim=fail')), 'notify.cloudflare.com')).toBe(
      false
    );
    expect(
      authenticated(h(PASS.replace('spf=pass', 'spf=softfail')), 'notify.cloudflare.com')
    ).toBe(false);
    expect(authenticated(h(PASS), 'evilcloudflare.com')).toBe(false);
    expect(authenticated(new Headers(), 'notify.cloudflare.com')).toBe(false);
  });

  it('keeps the subject as data: no links, no control characters, 200 at most', () => {
    expect(cleanSubject('Alert: see https://evil.example/x now')).toBe('Alert: see [link] now');
    expect(cleanSubject('a\u0007\r\nb')).toBe('a b');
    expect(cleanSubject('x'.repeat(300))).toHaveLength(200);
    expect(cleanSubject(null)).toBe('(no subject)');
  });

  it('classifies by the subject, and an unknown one is unrecognised', () => {
    expect(classify('DDoS attack detected on robotsforall.org.za')).toBe('critical');
    expect(classify('Workers usage approaching the limit')).toBe('warning');
    expect(classify('Hello from Cloudflare')).toBe('unrecognised');
    expect(classify('Download your invoice')).toBe('unrecognised');
  });
});

describe('receiving', () => {
  it('records a checked email and forwards a copy', async () => {
    const { message, seen } = mail();
    const got: unknown[] = [];
    const r = await receiveAlertEmail(
      message,
      { ALERTS_FORWARD_TO: 'owners@example.org' },
      (...a) => {
        got.push(a);
        return Promise.resolve();
      }
    );
    expect(r).toBe('recorded');
    expect(got).toEqual([['critical', 'notify.cloudflare.com', 'Your Worker is failing']]);
    expect(seen.forwarded).toBe('owners@example.org');
  });

  it('refuses, unread, another sender, a failed check or a huge email', async () => {
    for (const over of [
      { from: 'alerts@cloudflare-security.example' },
      { auth: '' },
      { auth: PASS.replace('spf=pass', 'spf=fail') },
      { size: MAX_EMAIL_BYTES + 1 }
    ]) {
      const { message, seen } = mail(over);
      let recorded = false;
      const r = await receiveAlertEmail(
        message,
        { ALERTS_FORWARD_TO: 'owners@example.org' },
        () => {
          recorded = true;
          return Promise.resolve();
        }
      );
      expect(r).toBe('refused');
      expect(recorded).toBe(false);
      expect(seen.rejected).toBe('Not accepted');
      expect(seen.forwarded).toBe('');
    }
  });

  it('still forwards the copy when recording fails, so nothing is lost', async () => {
    const { message, seen } = mail();
    const r = await receiveAlertEmail(message, { ALERTS_FORWARD_TO: 'owners@example.org' }, () =>
      Promise.reject(new Error('down'))
    );
    expect(r).toBe('forwarded only');
    expect(seen.forwarded).toBe('owners@example.org');
  });

  it('accepts a listed sender of the owner’s choosing', async () => {
    const { message } = mail({
      from: 'alerts@status.example.org',
      auth: 'mx.cloudflare.net; dkim=pass header.d=example.org; spf=pass'
    });
    const r = await receiveAlertEmail(message, { ALERT_SENDERS: 'example.org' }, () =>
      Promise.resolve()
    );
    expect(r).toBe('recorded');
  });
});

describe('security reports (RS-31)', () => {
  it('records a critical alert from any sender, keeping nothing of the report', async () => {
    const { message, seen } = mail({
      from: 'Someone <someone@example.com>',
      to: 'security@alerts.robotsforall.org.za',
      auth: '',
      subject: 'XSS on /projects/ by Jane Doe +27 82 000 0000'
    });
    const recorded: unknown[] = [];
    const result = await receiveAlertEmail(message, {}, (...args) => {
      recorded.push(args);
      return Promise.resolve();
    });
    expect(result).toBe('recorded');
    expect(recorded).toEqual([['critical', SECURITY_SENDER, SECURITY_SUBJECT]]);
    expect(seen.rejected).toBe('');
    expect(seen.forwarded).toBe('');
  });

  it('still sender-checks mail to the alerts address', async () => {
    const { message } = mail({
      from: 'someone@example.com',
      to: 'alerts@alerts.robotsforall.org.za'
    });
    expect(await receiveAlertEmail(message, {}, () => Promise.resolve())).toBe('refused');
  });
});

describe('alert webhooks (RS-g4b1)', () => {
  const post = (body: string, headers: Record<string, string> = {}, method = 'POST') =>
    new Request('https://robotsforall.org.za/notify/alerts/webhook', {
      method,
      headers: { 'cf-webhook-auth': 's3cret', 'content-type': 'application/json', ...headers },
      ...(method === 'POST' ? { body } : {})
    });
  const run = async (req: Request, secret: string | null = 's3cret', fail = false) => {
    const kept: [string, string, string][] = [];
    const res = await receiveAlertWebhook(
      req,
      secret === null ? {} : { ALERT_WEBHOOK_SECRET: secret },
      (kind, sender, subject) => {
        if (fail) return Promise.reject(new Error('down'));
        kept.push([kind, sender, subject]);
        return Promise.resolve();
      }
    );
    return { status: res.status, kept };
  };
  const alert = JSON.stringify({
    alert_type: 'dos_attack_l7',
    name: 'HTTP DDoS Attack Alert',
    text: 'See https://dash.cloudflare.com/abc for the attacker 203.0.113.9',
    data: { zone: 'robotsforall.org.za' },
    ts: 1766480000
  });

  it('is off (not found) until the secret is set', async () => {
    expect((await run(post(alert), null)).status).toBe(404);
    expect((await run(post(alert), '')).status).toBe(404);
  });

  it('refuses a wrong or missing secret, other methods, big and broken bodies', async () => {
    expect((await run(post(alert, { 'cf-webhook-auth': 'nope' }))).status).toBe(401);
    const none = post(alert);
    none.headers.delete('cf-webhook-auth');
    expect((await run(none)).status).toBe(401);
    expect((await run(post('', {}, 'GET'))).status).toBe(405);
    expect((await run(post('x'.repeat(MAX_WEBHOOK_BYTES + 1)))).status).toBe(413);
    expect((await run(post('{not json'))).status).toBe(400);
  });

  it('keeps only the alert type and name, cleaned and classified', async () => {
    const { status, kept } = await run(post(alert));
    expect(status).toBe(204);
    expect(kept).toEqual([['critical', WEBHOOK_SENDER, 'dos attack l7: HTTP DDoS Attack Alert']]);
    expect(kept[0]?.[2]).not.toMatch(/203\.0\.113|dash\.cloudflare/);
  });

  it('records what it can’t read as unrecognised, and asks again when recording fails', async () => {
    const test = JSON.stringify({ text: 'Hello World! This is a test message.' });
    expect((await run(post(test))).kept).toEqual([
      ['unrecognised', WEBHOOK_SENDER, '(no subject)']
    ]);
    expect((await run(post(alert), 's3cret', true)).status).toBe(503);
  });

  it('compares secrets whole', () => {
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abc', 'abd')).toBe(false);
    expect(sameSecret('abc', 'abcd')).toBe(false);
    expect(webhookSubject([1])).toBe('(no subject)');
  });
});
