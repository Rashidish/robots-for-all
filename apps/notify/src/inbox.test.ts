import { describe, expect, it } from 'vitest';
import { mailBody, mailboxOf, MAX_MAIL_BYTES, receiveInboxEmail } from './inbox';

const PASS =
  'mx.cloudflare.net; dkim=pass header.d=hope.example.org; spf=pass smtp.mailfrom=hope.example.org';

const RAW = [
  'From: Hope Trust <news@hope.example.org>',
  'Subject: Our news',
  'MIME-Version: 1.0',
  'Content-Type: multipart/alternative; boundary="b1"',
  '',
  '--b1',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Plain words',
  '--b1',
  'Content-Type: text/html; charset=utf-8',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  '<h2>Coding grants</h2><p>Closing date 31 March, R 500 000 =E2=80=94 apply=',
  ' now</p>',
  '--b1--',
  ''
].join('\r\n');

function mail(over: { auth?: string; size?: number; raw?: string; to?: string } = {}) {
  const seen = { rejected: '' };
  const raw = over.raw ?? RAW;
  const message = {
    from: 'news@hope.example.org',
    to: over.to ?? 'funding@alerts.robotsforall.org.za',
    headers: new Headers({
      'authentication-results': over.auth ?? PASS,
      subject: 'Our news: see https://hope.example.org/x'
    }),
    rawSize: over.size ?? raw.length,
    raw: new Response(raw).body as ReadableStream<Uint8Array>,
    setReject(reason: string) {
      seen.rejected = reason;
    }
  };
  return { message, seen };
}

describe('mailboxes', () => {
  it('knows funding@, with or without a +tag, and nothing else', () => {
    expect(mailboxOf('funding@alerts.robotsforall.org.za')).toBe('funding');
    expect(mailboxOf('<Funding+csi@alerts.robotsforall.org.za>')).toBe('funding');
    expect(mailboxOf('alerts@alerts.robotsforall.org.za')).toBeNull();
    expect(mailboxOf(undefined)).toBeNull();
  });
});

describe('reading a mail', () => {
  it('takes the HTML part, decoding quoted-printable and the charset', () => {
    expect(mailBody(RAW)).toEqual({
      type: 'html',
      body: '<h2>Coding grants</h2><p>Closing date 31 March, R 500 000 — apply now</p>'
    });
  });

  it('takes plain text, base64, and skips attachments', () => {
    const raw = [
      'Content-Type: multipart/mixed; boundary=x',
      '',
      '--x',
      'Content-Type: text/plain; charset=iso-8859-1',
      'Content-Transfer-Encoding: base64',
      '',
      btoa('Caf\u00e9 funding news'),
      '--x',
      'Content-Type: text/html',
      'Content-Disposition: attachment; filename=a.html',
      '',
      '<p>not this</p>',
      '--x--'
    ].join('\n');
    expect(mailBody(raw)).toEqual({ type: 'text', body: 'Café funding news' });
    expect(mailBody('Subject: x\n\n')).toBeNull();
  });
});

describe('receiving', () => {
  it('keeps a checked mail with its cleaned subject', async () => {
    const { message, seen } = mail();
    const got: unknown[] = [];
    const r = await receiveInboxEmail(message, 'funding', (...a) => {
      got.push(a);
      return Promise.resolve('kept');
    });
    expect(r).toBe('kept');
    expect(seen.rejected).toBe('');
    expect(got[0]).toEqual([
      'funding',
      'hope.example.org',
      'Our news: see [link]',
      'html',
      '<h2>Coding grants</h2><p>Closing date 31 March, R 500 000 — apply now</p>'
    ]);
  });

  it('refuses, unread, a failed check or a huge mail', async () => {
    for (const over of [
      { auth: '' },
      { auth: PASS.replace('spf=pass', 'spf=softfail') },
      { auth: PASS.replace('header.d=hope.example.org', 'header.d=other.example') },
      { size: MAX_MAIL_BYTES + 1 }
    ]) {
      const { message, seen } = mail(over);
      let kept = false;
      const r = await receiveInboxEmail(message, 'funding', () => {
        kept = true;
        return Promise.resolve('kept');
      });
      expect(r).toBe('refused');
      expect(kept).toBe(false);
      expect(seen.rejected).toBe('Not accepted');
    }
  });

  it('refuses a sender the database does not list, or a mail it could not keep', async () => {
    const a = mail();
    expect(await receiveInboxEmail(a.message, 'funding', () => Promise.resolve('not listed'))).toBe(
      'not listed'
    );
    expect(a.seen.rejected).toBe('Not accepted');
    const b = mail();
    expect(
      await receiveInboxEmail(b.message, 'funding', () => Promise.reject(new Error('down')))
    ).toBe('not kept');
  });
});
