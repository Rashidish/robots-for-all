// The email adapter (ADR-0021, ASM-3b) against a fake SMTP server: the conversation, the message,
// the per-run limit and what is tried again.
import { describe, expect, it } from 'vitest';
import {
  buildMessage,
  type Connect,
  createMailer,
  type EmailEnv,
  perRunBudget,
  sendEmail,
  type SmtpSocket,
  smtpConfig
} from './email';

const env: EmailEnv = {
  EMAIL_SMTP_HOST: 'mail.example.co.za',
  EMAIL_SMTP_PORT: '465',
  EMAIL_SMTP_PASSWORD: 'pw-secret',
  EMAIL_FROM: 'info@robotsforall.org.za',
  EMAIL_HOURLY_LIMIT: '120'
};

interface Server {
  /** Every command line the client sent (the message itself kept apart). */
  commands: string[];
  messages: string[];
  connects: { port: number; secureTransport: string }[];
  tls: number;
}

/**
 * A fake SMTP server. `answer` may change the reply to one command (return null for the default).
 */
function fakeServer(
  opts: {
    ehlo?: string[];
    answer?: (cmd: string, s: Server) => string | null;
    greeting?: string;
    silent?: boolean;
  } = {}
): { connect: Connect; server: Server } {
  const server: Server = { commands: [], messages: [], connects: [], tls: 0 };
  const ehlo = opts.ehlo ?? ['AUTH PLAIN LOGIN', 'STARTTLS', '8BITMIME'];
  const make = (greet: boolean): SmtpSocket => {
    let push!: (s: string) => void;
    let end!: () => void;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        push = (s) => c.enqueue(new TextEncoder().encode(s));
        end = () => c.close();
      }
    });
    let buf = '';
    let inData = false;
    let login = 0; // AUTH LOGIN: 1 waiting for the user name, 2 for the password
    const dec = new TextDecoder();
    const respond = (cmd: string) => {
      const custom = opts.answer?.(cmd, server);
      if (custom !== null && custom !== undefined) return push(custom);
      const verb = (cmd.split(/[ :]/)[0] ?? '').toUpperCase();
      if (login === 1) {
        login = 2;
        return push('334 UGFzc3dvcmQ6\r\n');
      }
      if (login === 2) {
        login = 0;
        return push('235 ok\r\n');
      }
      if (verb === 'EHLO')
        push(
          [
            '250-mail.example.co.za',
            ...ehlo.map((l, i) => (i < ehlo.length - 1 ? `250-${l}` : `250 ${l}`))
          ].join('\r\n') + '\r\n'
        );
      else if (verb === 'STARTTLS') push('220 go ahead\r\n');
      else if (verb === 'AUTH' && cmd.startsWith('AUTH LOGIN')) {
        login = 1;
        push('334 VXNlcm5hbWU6\r\n');
      } else if (verb === 'AUTH') push('235 ok\r\n');
      else if (verb === 'DATA') {
        inData = true;
        push('354 go\r\n');
      } else if (verb === 'QUIT') {
        push('221 bye\r\n');
        end();
      } else push('250 ok\r\n');
    };
    const writable = new WritableStream<Uint8Array>({
      write(chunk) {
        buf += dec.decode(chunk);
        for (;;) {
          if (inData) {
            const i = buf.indexOf('\r\n.\r\n');
            if (i < 0) return;
            server.messages.push(buf.slice(0, i + 2));
            buf = buf.slice(i + 5);
            inData = false;
            const custom = opts.answer?.('<message>', server);
            push(custom ?? '250 2.0.0 Ok: queued as ABC123\r\n');
            continue;
          }
          const i = buf.indexOf('\r\n');
          if (i < 0) return;
          const cmd = buf.slice(0, i);
          buf = buf.slice(i + 2);
          server.commands.push(cmd);
          respond(cmd);
        }
      }
    });
    if (greet && !opts.silent)
      queueMicrotask(() => push(opts.greeting ?? '220 mail.example.co.za ESMTP\r\n'));
    return {
      readable,
      writable,
      startTls() {
        server.tls++;
        return make(false); // no new greeting after the upgrade
      },
      close: () => Promise.resolve()
    };
  };
  const connect: Connect = (address, options) => {
    server.connects.push({ port: address.port, secureTransport: options.secureTransport });
    return make(true);
  };
  return { connect, server };
}

const mail = (to = 'official@district.example.gov.za') => ({
  to,
  subject: 'Please agree',
  text: 'Line one\n.\nLine three'
});

const decodeBody = (msg: string) => {
  const body = (msg.split('\r\n\r\n')[1] ?? '').replace(/\r\n/g, '');
  return new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)));
};

describe('smtpConfig', () => {
  it('needs the host, the sender and the password', () => {
    expect(smtpConfig(env)).toMatchObject({
      host: 'mail.example.co.za',
      port: 465,
      user: 'info@robotsforall.org.za'
    });
    expect(smtpConfig({ ...env, EMAIL_SMTP_PASSWORD: '' })).toBeNull();
    expect(smtpConfig({ ...env, EMAIL_SMTP_HOST: '' })).toBeNull();
    expect(smtpConfig({ ...env, EMAIL_FROM: 'not an address' })).toBeNull();
    expect(smtpConfig({ ...env, EMAIL_SMTP_HOST: 'mail.example.co.za\r\nX' })).toBeNull();
  });
  it('takes 465 or 587 only, and a sensible limit', () => {
    expect(smtpConfig({ ...env, EMAIL_SMTP_PORT: '25' })).toBeNull();
    expect(smtpConfig({ ...env, EMAIL_SMTP_PORT: '587' })?.port).toBe(587);
    expect(smtpConfig({ ...env, EMAIL_SMTP_PORT: '' })?.port).toBe(465);
    expect(smtpConfig({ ...env, EMAIL_HOURLY_LIMIT: 'lots' })?.hourlyLimit).toBe(60);
    expect(smtpConfig({ ...env, EMAIL_SMTP_USER: 'login-name' })?.user).toBe('login-name');
  });
  it('sends a twelfth of the hourly limit per run, at least one', () => {
    expect(perRunBudget(120)).toBe(10);
    expect(perRunBudget(5)).toBe(1);
  });
});

describe('buildMessage', () => {
  const cfg = { from: 'info@robotsforall.org.za', fromName: 'Robots For All' };
  it('is plain UTF-8 text in base64, so no body line can end the message', () => {
    const msg = buildMessage(cfg, mail(), 'id-1', new Date('2026-12-24T10:00:00Z'));
    expect(msg).toContain('From: "Robots For All" <info@robotsforall.org.za>\r\n');
    expect(msg).toContain('To: <official@district.example.gov.za>\r\n');
    expect(msg).toContain('Message-ID: <id-1@robotsforall.org.za>\r\n');
    expect(msg).toContain('Date: Thu, 24 Dec 2026 10:00:00 +0000\r\n');
    expect(msg).toContain('Content-Type: text/plain; charset=UTF-8\r\n');
    expect(msg.endsWith('\r\n.\r\n')).toBe(true);
    expect(msg.slice(0, -5)).not.toContain('\r\n.\r\n');
    expect(decodeBody(msg.slice(0, -3))).toBe('Line one\r\n.\r\nLine three');
  });
  it('encodes other languages in the subject and stops header injection', () => {
    const msg = buildMessage(
      cfg,
      { ...mail(), subject: 'Siyabonga — ngiyabonga\r\nBcc: x@y.z' },
      'id'
    );
    const subject = msg.split('\r\n').find((l) => l.startsWith('Subject:'));
    expect(subject).toMatch(/^Subject: =\?UTF-8\?B\?/);
    expect(msg).not.toMatch(/\r\nBcc:/);
  });
  it('keeps only the allowed extra headers', () => {
    const msg = buildMessage(
      cfg,
      { ...mail(), headers: { 'List-Unsubscribe': '<https://x/u>', Bcc: 'a@b.c' } },
      'id'
    );
    expect(msg).toContain('List-Unsubscribe: <https://x/u>\r\n');
    expect(msg).not.toContain('Bcc');
  });
});

describe('createMailer', () => {
  it('reports "not set up" without settings, as before', async () => {
    const { connect, server } = fakeServer();
    const m = createMailer({}, connect);
    expect(await m.send(mail())).toEqual({ ok: false, final: false, error: 'not set up' });
    expect(server.connects).toHaveLength(0);
    expect(await sendEmail()).toEqual({ ok: false, final: false, error: 'not set up' });
  });

  it('sends on port 465 with TLS from the start and the PLAIN login, in one session', async () => {
    const { connect, server } = fakeServer();
    const m = createMailer(env, connect);
    const [a, b] = await Promise.all([m.send(mail()), m.send(mail('second@example.org'))]);
    await m.close();
    expect(a).toEqual({ ok: true, providerId: '2.0.0 Ok: queued as ABC123' });
    expect(b.ok).toBe(true);
    expect(m.sent).toBe(2);
    expect(server.connects).toEqual([{ port: 465, secureTransport: 'on' }]);
    expect(server.commands[0]).toBe('EHLO robotsforall.org.za');
    expect(server.commands[1]).toBe(`AUTH PLAIN ${btoa('\0info@robotsforall.org.za\0pw-secret')}`);
    expect(server.commands.filter((c) => c.startsWith('MAIL FROM'))).toHaveLength(2);
    expect(server.commands).toContain('RCPT TO:<second@example.org>');
    expect(server.commands.at(-1)).toBe('QUIT');
    expect(server.messages).toHaveLength(2);
  });

  it('upgrades with STARTTLS on 587 and uses LOGIN when PLAIN is not offered', async () => {
    const { connect, server } = fakeServer({ ehlo: ['AUTH LOGIN', 'STARTTLS'] });
    const m = createMailer({ ...env, EMAIL_SMTP_PORT: '587' }, connect);
    expect((await m.send(mail())).ok).toBe(true);
    await m.close();
    expect(server.connects[0]).toEqual({ port: 587, secureTransport: 'starttls' });
    expect(server.tls).toBe(1);
    expect(server.commands.slice(0, 6)).toEqual([
      'EHLO robotsforall.org.za',
      'STARTTLS',
      'EHLO robotsforall.org.za',
      'AUTH LOGIN',
      btoa('info@robotsforall.org.za'),
      btoa('pw-secret')
    ]);
  });

  it('refuses 587 without STARTTLS, so the password never goes in the clear', async () => {
    const { connect, server } = fakeServer({ ehlo: ['AUTH PLAIN'] });
    const m = createMailer({ ...env, EMAIL_SMTP_PORT: '587' }, connect);
    const r = await m.send(mail());
    expect(r).toMatchObject({ ok: false, final: false });
    expect(server.commands.some((c) => c.startsWith('AUTH'))).toBe(false);
  });

  it('stops at the run budget; the rest wait for the next run', async () => {
    const { connect, server } = fakeServer();
    const m = createMailer(env, connect, { budget: 1 });
    expect((await m.send(mail())).ok).toBe(true);
    expect(await m.send(mail())).toEqual({ ok: false, final: false, error: 'hourly limit' });
    expect(server.messages).toHaveLength(1);
    const none = createMailer(env, connect, { budget: 0 });
    expect(await none.send(mail())).toMatchObject({ ok: false, final: false });
  });

  it('a login refused stops the run after one try, and never shows the password', async () => {
    const { connect, server } = fakeServer({
      answer: (cmd) => (cmd.startsWith('AUTH') ? '535 bad login\r\n' : null)
    });
    const m = createMailer(env, connect);
    const a = await m.send(mail());
    const b = await m.send(mail());
    expect(a).toMatchObject({ ok: false, final: false });
    expect(JSON.stringify(a)).not.toContain('pw-secret');
    expect(JSON.stringify(a)).not.toContain(btoa('\0info@robotsforall.org.za\0pw-secret'));
    expect(b).toMatchObject({ ok: false, final: false });
    expect(server.connects).toHaveLength(1);
  });

  it('an address refused for good is final, and the session carries on', async () => {
    const { connect, server } = fakeServer({
      answer: (cmd) => (cmd === 'RCPT TO:<gone@example.org>' ? '550 no such user\r\n' : null)
    });
    const m = createMailer(env, connect);
    const a = await m.send(mail('gone@example.org'));
    expect(a).toEqual({ ok: false, final: true, error: 'RCPT: 550' });
    expect(JSON.stringify(a)).not.toContain('gone@');
    expect(server.commands).toContain('RSET');
    expect((await m.send(mail())).ok).toBe(true);
  });

  it('a busy server (4xx) is tried again next run', async () => {
    const { connect } = fakeServer({
      answer: (cmd) => (cmd.startsWith('MAIL') ? '451 try later\r\n' : null)
    });
    const m = createMailer(env, connect);
    expect(await m.send(mail())).toEqual({ ok: false, final: false, error: 'MAIL: 451' });
  });

  it('refuses a bad address before connecting', async () => {
    const { connect, server } = fakeServer();
    const m = createMailer(env, connect);
    expect(await m.send(mail('a@b.c>\r\nRCPT TO:<x@y.z'))).toMatchObject({
      ok: false,
      final: true
    });
    expect(server.connects).toHaveLength(0);
  });

  it('a server that never answers times out', async () => {
    const { connect } = fakeServer({ silent: true });
    const m = createMailer(env, connect, { timeoutMs: 20 });
    expect(await m.send(mail())).toEqual({ ok: false, final: false, error: 'server: timed out' });
  });
});
