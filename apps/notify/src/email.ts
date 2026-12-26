// Email (assessment ASM-3b, parent engagement PE-10, ADR-0021): sent through the owner's mailbox
// host with its SMTP login. The server, port, sender address and hourly limit are Worker variables
// (wrangler.jsonc); the login's password is a Worker secret (EMAIL_SMTP_PASSWORD), never written
// in code or config. Until the host, sender and password are all set, every email reports
// "not set up": the district's emails and the other service emails stay queued and are tried again
// on the next run.
//
// One SMTP session per cron run carries every email of that run, one at a time. Plain text only,
// UTF-8, sent as base64 (so no line of the body can end the message early); no tracking, no
// rewritten links, nothing logged.
import type { SendResult } from './whatsapp';

export interface EmailEnv {
  /** The SMTP server of the owner's mailbox host, e.g. mail.example.co.za. */
  EMAIL_SMTP_HOST?: string;
  /** 465 (TLS from the start, the default) or 587 (STARTTLS). Port 25 is closed on Workers. */
  EMAIL_SMTP_PORT?: string;
  /** The login's user name; the sender address when unset. */
  EMAIL_SMTP_USER?: string;
  /** Secret: the login's password (`wrangler secret put EMAIL_SMTP_PASSWORD`). */
  EMAIL_SMTP_PASSWORD?: string;
  /** The sender address, a mailbox on our own domain (e.g. info@robotsforall.org.za). */
  EMAIL_FROM?: string;
  /** The sender's name shown in mail apps; "Robots For All" when unset. */
  EMAIL_FROM_NAME?: string;
  /** The mailbox host's limit on emails an hour; DEFAULT_HOURLY_LIMIT when unset. */
  EMAIL_HOURLY_LIMIT?: string;
}

export interface Email {
  to: string;
  subject: string;
  text: string;
  /** Extra headers, e.g. List-Unsubscribe on every newsletter (NL-3). */
  headers?: Record<string, string>;
  /**
   * The From address shown, when it isn't the configured sender (the Outbox's per-kind address,
   * OB-3). Used only when it is on the sender's own domain; the envelope sender stays the login's.
   */
  from?: { address: string; name?: string };
}

/** A TCP connection as `cloudflare:sockets` gives it (a fake one in tests). */
export interface SmtpSocket {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  startTls(): SmtpSocket;
  close(): Promise<void>;
}
export type Connect = (
  address: { hostname: string; port: number },
  options: { secureTransport: 'on' | 'starttls'; allowHalfOpen: boolean }
) => SmtpSocket;

/** Used when the owner hasn't given the host's limit: well under any shared host's. */
export const DEFAULT_HOURLY_LIMIT = 60;
/** The service runs every five minutes, so a twelfth of the hourly limit per run. */
export const RUNS_PER_HOUR = 12;
/** The error when the run's share of the hourly limit is used: not a failure, just "later". */
export const OVER_LIMIT = 'hourly limit';
/** How long to wait for the server's answer to one command. */
export const SMTP_TIMEOUT_MS = 15_000;

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
  fromName: string;
  hourlyLimit: number;
}

const EMAIL_RE = /^[^\s@<>()",;:\\[\]]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** The settings, or null while anything needed is missing or not valid. */
export function smtpConfig(env: EmailEnv): SmtpConfig | null {
  const host = env.EMAIL_SMTP_HOST?.trim() ?? '';
  const from = env.EMAIL_FROM?.trim() ?? '';
  const password = env.EMAIL_SMTP_PASSWORD ?? '';
  if (!host || !password || !EMAIL_RE.test(from)) return null;
  if (!/^[A-Za-z0-9.-]+$/.test(host)) return null;
  const port = Number(env.EMAIL_SMTP_PORT?.trim() || 465);
  if (port !== 465 && port !== 587) return null;
  const limit = Number(env.EMAIL_HOURLY_LIMIT?.trim() || DEFAULT_HOURLY_LIMIT);
  return {
    host,
    port,
    user: env.EMAIL_SMTP_USER?.trim() || from,
    password,
    from,
    fromName: env.EMAIL_FROM_NAME?.trim() || 'Robots For All',
    hourlyLimit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : DEFAULT_HOURLY_LIMIT
  };
}

/** How many emails one run may send: a twelfth of the hourly limit, at least one. */
export const perRunBudget = (hourlyLimit: number) =>
  Math.max(1, Math.floor(hourlyLimit / RUNS_PER_HOUR));

/** Without a mailer (not set up, or a test that brings none): nothing is sent, all stays queued. */
export function sendEmail(env?: EmailEnv): Promise<SendResult> {
  void env; // the run's mailer (createMailer) does the sending; this stands in without one
  return Promise.resolve({ ok: false, final: false, error: 'not set up' });
}

// ---- The message ------------------------------------------------------------------------------

const enc = new TextEncoder();

function base64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
const b64 = (s: string) => base64(enc.encode(s));

/** A header value on one line: line breaks (header injection) become spaces. */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

/** RFC 2047: plain ASCII as it is, anything else as UTF-8 base64 words. */
function headerWord(s: string): string {
  const v = oneLine(s);
  if (/^[\x20-\x7e]*$/.test(v)) return v;
  // Split by characters, never inside one, so each word stays under 75 characters.
  const words: string[] = [];
  let chunk = '';
  for (const ch of v) {
    if (enc.encode(chunk + ch).length > 45) {
      words.push(`=?UTF-8?B?${b64(chunk)}?=`);
      chunk = '';
    }
    chunk += ch;
  }
  if (chunk) words.push(`=?UTF-8?B?${b64(chunk)}?=`);
  return words.join('\r\n ');
}

/** The sender's name, quoted (or encoded) so a comma or a quote in it can't break the header. */
function displayName(name: string): string {
  const v = oneLine(name);
  if (/^[\x20-\x7e]*$/.test(v)) return `"${v.replace(/["\\]/g, '')}"`;
  return headerWord(v);
}

/** Extra headers we allow callers to set (anything else is dropped). */
const EXTRA_HEADERS = new Set(['list-unsubscribe', 'list-unsubscribe-post', 'reply-to']);

/** The From shown: the email's own when it is a valid address on the sender's domain. */
export function shownFrom(
  cfg: Pick<SmtpConfig, 'from' | 'fromName'>,
  m: Pick<Email, 'from'>
): { address: string; name: string } {
  const domain = (cfg.from.split('@')[1] ?? '').toLowerCase();
  const address = m.from?.address.trim().toLowerCase() ?? '';
  if (!EMAIL_RE.test(address) || address.split('@')[1] !== domain)
    return { address: cfg.from, name: cfg.fromName };
  return { address, name: m.from?.name?.trim() || cfg.fromName };
}

/** The whole message as sent after DATA, ending with the lone dot. */
export function buildMessage(
  cfg: Pick<SmtpConfig, 'from' | 'fromName'>,
  m: Email,
  messageId: string,
  now = new Date()
): string {
  const domain = cfg.from.split('@')[1];
  const shown = shownFrom(cfg, m);
  const lines = [
    `From: ${displayName(shown.name)} <${shown.address}>`,
    `To: <${m.to}>`,
    `Subject: ${headerWord(m.subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${messageId}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64'
  ];
  for (const [k, v] of Object.entries(m.headers ?? {})) {
    if (!EXTRA_HEADERS.has(k.toLowerCase()) || !/^[A-Za-z-]+$/.test(k)) continue;
    lines.push(`${k}: ${oneLine(v)}`);
  }
  const body = b64(m.text.replace(/\r?\n/g, '\r\n')).replace(/.{1,76}/g, '$&\r\n');
  return `${lines.join('\r\n')}\r\n\r\n${body}.\r\n`;
}

// ---- The SMTP conversation -------------------------------------------------------------------

interface Reply {
  code: number;
  lines: string[];
}

class SmtpError extends Error {
  readonly code: number;
  constructor(message: string, code: number) {
    super(message);
    this.code = code;
  }
}

/** Reads the server's replies line by line (a reply may span several "250-" lines). */
class Conversation {
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private buffer = '';
  private dec = new TextDecoder();
  readonly socket: SmtpSocket;
  private timeoutMs: number;

  constructor(socket: SmtpSocket, timeoutMs: number) {
    this.socket = socket;
    this.timeoutMs = timeoutMs;
    this.reader = socket.readable.getReader();
    this.writer = socket.writable.getWriter();
  }

  private async line(): Promise<string> {
    for (;;) {
      const i = this.buffer.indexOf('\r\n');
      if (i >= 0) {
        const l = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 2);
        return l;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new SmtpError('timed out', 0)), this.timeoutMs);
      });
      try {
        const { value, done } = await Promise.race([this.reader.read(), timeout]);
        if (done) throw new SmtpError('connection closed', 0);
        this.buffer += this.dec.decode(value, { stream: true });
      } finally {
        clearTimeout(timer);
      }
    }
  }

  async reply(): Promise<Reply> {
    const lines: string[] = [];
    for (;;) {
      const l = await this.line();
      const code = Number(l.slice(0, 3));
      if (!/^\d{3}([ -]|$)/.test(l)) throw new SmtpError('bad reply', 0);
      lines.push(l.slice(4));
      if (l[3] !== '-') return { code, lines };
    }
  }

  /** Sends a command (or nothing, for the greeting) and checks the reply's code. An error names
   * only the command's verb, never an address or the login. */
  async expect(command: string | null, ok: number[]): Promise<Reply> {
    if (command !== null) await this.writer.write(enc.encode(`${command}\r\n`));
    const r = await this.reply();
    if (!ok.includes(r.code)) {
      const verb = command === null ? 'greeting' : (command.match(/^[A-Z]+/)?.[0] ?? 'login');
      throw new SmtpError(`${verb}: ${r.code}`, r.code);
    }
    return r;
  }

  async writeRaw(s: string) {
    await this.writer.write(enc.encode(s));
  }

  release() {
    this.reader.releaseLock();
    this.writer.releaseLock();
  }
}

/** The login, by PLAIN when the server offers it, else LOGIN. */
async function authenticate(c: Conversation, ehlo: Reply, cfg: SmtpConfig) {
  const auth = ehlo.lines.find((l) => /^AUTH[ =]/i.test(l))?.toUpperCase() ?? '';
  if (/\bPLAIN\b/.test(auth) || !/\bLOGIN\b/.test(auth)) {
    await c.expect(`AUTH PLAIN ${b64(`\0${cfg.user}\0${cfg.password}`)}`, [235]);
    return;
  }
  await c.expect('AUTH LOGIN', [334]);
  await c.expect(b64(cfg.user), [334]);
  await c.expect(b64(cfg.password), [235]);
}

/** Opens a session: greeting, EHLO, STARTTLS on 587, the login. */
async function open(connect: Connect, cfg: SmtpConfig, timeoutMs: number): Promise<Conversation> {
  const name = cfg.from.split('@')[1];
  let socket = connect(
    { hostname: cfg.host, port: cfg.port },
    { secureTransport: cfg.port === 465 ? 'on' : 'starttls', allowHalfOpen: false }
  );
  let c = new Conversation(socket, timeoutMs);
  try {
    await c.expect(null, [220]);
    let ehlo = await c.expect(`EHLO ${name}`, [250]);
    if (cfg.port === 587) {
      if (!ehlo.lines.some((l) => /^STARTTLS\b/i.test(l)))
        throw new SmtpError('STARTTLS not offered', 0);
      await c.expect('STARTTLS', [220]);
      c.release();
      socket = socket.startTls();
      c = new Conversation(socket, timeoutMs);
      ehlo = await c.expect(`EHLO ${name}`, [250]);
    }
    await authenticate(c, ehlo, cfg);
    return c;
  } catch (e) {
    await socket.close().catch(() => undefined);
    throw e;
  }
}

/** One email on an open session; returns the server's answer to DATA (often its queue id). */
async function deliver(c: Conversation, cfg: SmtpConfig, m: Email): Promise<string | null> {
  await c.expect(`MAIL FROM:<${cfg.from}>`, [250]);
  await c.expect(`RCPT TO:<${m.to}>`, [250, 251]);
  await c.expect('DATA', [354]);
  await c.writeRaw(buildMessage(cfg, m, crypto.randomUUID()));
  const r = await c.reply();
  if (r.code !== 250) throw new SmtpError(`message: ${r.code}`, r.code);
  return r.lines[0]?.slice(0, 120) || null;
}

export interface Mailer {
  send(m: Email): Promise<SendResult>;
  /** Ends the session (QUIT); call once the run's jobs have finished. */
  close(): Promise<void>;
  /** How many emails went in this run. */
  readonly sent: number;
}

/**
 * A mailer for one run. Emails go one at a time over one session, opened on the first email. At
 * most `budget` emails go (a twelfth of the hourly limit unless given); past that, or once the
 * server can't be reached or refuses the login, the rest report a failure worth another try, so
 * they stay queued for the next run and the server is never hammered. An address the server
 * refuses for good (5xx after RCPT) is final: the caller skips it.
 */
export function createMailer(
  env: EmailEnv,
  connect: Connect,
  options: { budget?: number; timeoutMs?: number } = {}
): Mailer {
  const cfg = smtpConfig(env);
  let budget = cfg ? (options.budget ?? perRunBudget(cfg.hourlyLimit)) : 0;
  const timeoutMs = options.timeoutMs ?? SMTP_TIMEOUT_MS;
  let session: Promise<Conversation> | null = null;
  let broken: string | null = cfg ? null : 'not set up';
  let queue: Promise<unknown> = Promise.resolve();
  let sent = 0;

  const one = async (m: Email): Promise<SendResult> => {
    if (broken || !cfg) return { ok: false, final: false, error: broken ?? 'not set up' };
    if (!EMAIL_RE.test(m.to)) return { ok: false, final: true, error: 'not a valid address' };
    if (budget <= 0) return { ok: false, final: false, error: OVER_LIMIT };
    let c: Conversation;
    try {
      session ??= open(connect, cfg, timeoutMs);
      c = await session;
    } catch (e) {
      broken = `server: ${(e as Error).message}`;
      return { ok: false, final: false, error: broken };
    }
    budget--;
    try {
      const id = await deliver(c, cfg, m);
      sent++;
      return { ok: true, providerId: id };
    } catch (e) {
      const code = e instanceof SmtpError ? e.code : 0;
      if (code >= 500 && code < 600 && /^RCPT/.test((e as Error).message)) {
        // Refused for good: reset so the session can carry the next email.
        await c.expect('RSET', [250]).catch(() => {
          broken = 'server: reset failed';
        });
        return { ok: false, final: true, error: (e as Error).message };
      }
      if (code >= 400 && code < 500) {
        await c.expect('RSET', [250]).catch(() => {
          broken = 'server: reset failed';
        });
        return { ok: false, final: false, error: (e as Error).message };
      }
      // Anything else (the connection went, a 5xx on the message): stop for this run.
      broken = `server: ${(e as Error).message}`;
      return { ok: false, final: false, error: broken };
    }
  };

  return {
    send(m) {
      const r = queue.then(() => one(m));
      queue = r.catch(() => undefined);
      return r;
    },
    async close() {
      await queue;
      if (!session) return;
      const s = session;
      session = null;
      try {
        const c = await s;
        await c.expect('QUIT', [221]).catch(() => undefined);
        await c.socket.close().catch(() => undefined);
      } catch {
        // never opened
      }
    },
    get sent() {
      return sent;
    }
  };
}
