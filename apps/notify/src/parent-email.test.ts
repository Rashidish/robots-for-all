// A parent's email (EMAIL-b, PE-10): signed links, the email itself, the page a link opens and
// sending through the run's mailer, with a fake database and a fake mailer.
import { describe, expect, it } from 'vitest';
import { type Env, handle, sendDue, words } from './handler';
import type { Email } from './email';
import { actionLink, parentEmail, readActionLink } from './parent-email';

const NOON = new Date('2027-01-16T10:00:00Z');
const MSG = '11111111-2222-4333-8444-555555555555';
const SECRET = 'link-secret';
const SITE = 'https://robotsforall.org.za';
const env: Env = {
  SUPABASE_URL: 'https://db.test',
  SUPABASE_SERVICE_KEY: 'service',
  SITE_URL: SITE,
  EMAIL_LINK_SECRET: SECRET,
  EMAIL_SMTP_HOST: 'mail.example.co.za',
  EMAIL_SMTP_PASSWORD: 'pw',
  EMAIL_FROM: 'info@robotsforall.org.za'
};
const due = (extra: Record<string, unknown> = {}) => ({
  id: 'd-email',
  message_id: MSG,
  channel: 'email',
  kind: 'question',
  phone: null,
  email: 'parent@example.org',
  body: 'What did the crank do?',
  language: 'en',
  lesson_id: 'p1-crank-01',
  nickname: null,
  ...extra
});

function fakeDb(queue: unknown[][], answers: Record<string, unknown> = {}) {
  const calls: { fn: string; body: unknown }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const fn = url.split('/rpc/')[1] ?? url;
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ fn, body });
    if (fn === 'notify_config')
      return Response.json({
        channels: ['email'],
        quiet_from: 19,
        quiet_to: 7,
        per_parent_week: 1
      });
    if (fn === 'notify_templates') return Response.json([]);
    if (fn === 'notify_due') return Response.json(queue.shift() ?? []);
    if (fn in answers) return Response.json(answers[fn]);
    return Response.json(null);
  }) as typeof fetch;
  return { calls, fetch: fetcher };
}

describe('signed links', () => {
  it('reads back only what we signed', async () => {
    const link = await actionLink(SITE, SECRET, MSG, 'did_it', 'en');
    const path = new URL(link).pathname;
    expect(link).toMatch(
      /^https:\/\/robotsforall\.org\.za\/notify\/email\/did_it\/[0-9a-f-]{36}\.[\w-]{22}$/
    );
    expect(await readActionLink(SECRET, path)).toEqual({ action: 'did_it', messageId: MSG });
    // Another answer, another message or another secret: refused.
    expect(await readActionLink(SECRET, path.replace('/did_it/', '/help/'))).toBeNull();
    expect(await readActionLink(SECRET, path.replace(MSG, MSG.replace('1111', '2222')))).toBeNull();
    expect(await readActionLink('other', path)).toBeNull();
    expect(await readActionLink('', path)).toBeNull();
  });
  it('carries the language, never anything else', async () => {
    expect(await actionLink(SITE, SECRET, MSG, 'stop', 'zu')).toMatch(/\?l=zu$/);
    expect(await actionLink(SITE, SECRET, MSG, 'stop', 'en')).not.toContain('?');
  });
});

describe('the email', () => {
  const input = {
    messageId: MSG,
    kind: 'question',
    to: 'parent@example.org',
    body: 'What did the crank do?',
    link: `${SITE}/home/p1-crank-01/`,
    language: 'en'
  };
  it('has the question, its link, three answer links and a one-click unsubscribe', async () => {
    const e = await parentEmail(input, SITE, SECRET, words);
    expect(e.subject).toBe("This week's question from Robots For All");
    expect(e.text).toContain('What did the crank do?');
    expect(e.text).toContain(`${SITE}/home/p1-crank-01/`);
    for (const r of ['did_it', 'not_yet', 'help'])
      expect(e.text).toContain(`${SITE}/notify/email/${r}/${MSG}.`);
    expect(e.text).toMatch(/We did it: https:/);
    const stop = e.headers?.['List-Unsubscribe'] ?? '';
    expect(stop).toMatch(/^<https:\/\/robotsforall\.org\.za\/notify\/email\/stop\/.+>$/);
    expect(e.text).toContain(stop.slice(1, -1));
    expect(e.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });
  it('other messages have no answer buttons', async () => {
    const e = await parentEmail(
      { ...input, kind: 'plan', body: 'The plan is out.' },
      SITE,
      SECRET,
      words
    );
    expect(e.subject).toBe('A message from Robots For All');
    expect(e.text).not.toContain('/did_it/');
    expect(e.text).toContain('/notify/email/stop/');
  });
});

describe('the page a link opens', () => {
  const open = async (action: string, method = 'GET', answers: Record<string, unknown> = {}) => {
    const db = fakeDb([], answers);
    const link = await actionLink(SITE, SECRET, MSG, action as 'did_it', 'en');
    const res = await handle(new Request(link, { method }), env, { fetch: db.fetch });
    return { res, html: await res.text(), calls: db.calls };
  };

  it('opening records nothing: it shows one button (scanners open links too)', async () => {
    const { res, html, calls } = await open('did_it');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(html).toContain('<form method="post"><button type="submit">We did it</button></form>');
    expect(calls).toEqual([]);
  });

  it('the tap records the answer', async () => {
    const { html, calls } = await open('not_yet', 'POST', { notify_reply_email: true });
    expect(calls).toEqual([
      { fn: 'notify_reply_email', body: { p_message: MSG, p_reply: 'not_yet' } }
    ]);
    expect(html).toContain('Your answer is sent.');
    const stale = await open('help', 'POST', { notify_reply_email: false });
    expect(stale.html).toContain('isn&#39;t waiting for an answer any more');
  });

  it('unsubscribe asks first, then stops email (the one-click POST too)', async () => {
    const ask = await open('stop');
    expect(ask.html).toContain('<button type="submit">Stop these emails</button>');
    expect(ask.calls).toEqual([]);
    const { html, calls } = await open('stop', 'POST', { notify_stop_email: 1 });
    expect(calls).toEqual([{ fn: 'notify_stop_email', body: { p_message: MSG } }]);
    expect(html).toContain('You won&#39;t get these messages by email any more.');
  });

  it('a link we did not sign does nothing', async () => {
    const db = fakeDb([]);
    const res = await handle(
      new Request(`${SITE}/notify/email/did_it/${MSG}.AAAAAAAAAAAAAAAAAAAAAA`, { method: 'POST' }),
      env,
      { fetch: db.fetch }
    );
    expect(res.status).toBe(404);
    expect(db.calls).toEqual([]);
    const off = await handle(
      new Request(await actionLink(SITE, SECRET, MSG, 'did_it', 'en'), { method: 'POST' }),
      { ...env, EMAIL_LINK_SECRET: '' },
      { fetch: db.fetch }
    );
    expect(off.status).toBe(404);
  });
});

describe('sending a parent’s email (sendDue)', () => {
  it('goes through the run’s mailer and reports the result', async () => {
    const sent: Email[] = [];
    const db = fakeDb([[due()]]);
    const n = await sendDue(
      env,
      {
        fetch: db.fetch,
        email: (m) => {
          sent.push(m);
          return Promise.resolve({ ok: true, providerId: 'queued 1' });
        }
      },
      50,
      NOON
    );
    expect(n).toBe(1);
    expect(sent[0]?.to).toBe('parent@example.org');
    expect(db.calls.find((c) => c.fn === 'notify_result')?.body).toMatchObject({
      p_id: 'd-email',
      p_ok: true,
      p_provider_id: 'queued 1'
    });
  });

  it('without the settings or the link secret it falls back at once, as before', async () => {
    for (const e of [
      { ...env, EMAIL_LINK_SECRET: '' },
      { ...env, EMAIL_SMTP_HOST: '' }
    ]) {
      const db = fakeDb([[due()]]);
      await sendDue(
        e,
        { fetch: db.fetch, email: () => Promise.reject(new Error('not called')) },
        50,
        NOON
      );
      expect(db.calls.find((c) => c.fn === 'notify_result')?.body).toMatchObject({
        p_ok: false,
        p_final: true,
        p_error: 'not set up'
      });
    }
  });

  it('over the run’s share of the limit it stays queued, not counted as a try', async () => {
    const db = fakeDb([[due()]]);
    await sendDue(
      env,
      {
        fetch: db.fetch,
        email: () => Promise.resolve({ ok: false, final: false, error: 'hourly limit' })
      },
      50,
      NOON
    );
    expect(db.calls.some((c) => c.fn === 'notify_result')).toBe(false);
  });
});
