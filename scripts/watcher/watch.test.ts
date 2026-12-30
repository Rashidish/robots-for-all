// The outside watcher (RS-29, RS-g4b2): checks, when to text, and what is sent.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript module
import * as w from './watch.mjs';

interface Result {
  name: string;
  ok: boolean;
  status: number;
}
interface State {
  fails: number;
  down: string[];
  since: number | null;
  told: number | null;
  day: string;
  sent: number;
}
const decide = w.decide as (
  prev: Partial<State>,
  results: Result[],
  now: number
) => { state: State; line: string | null };

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 24, 8, 0);
const up: Result[] = [
  { name: 'site', ok: true, status: 200 },
  { name: 'db', ok: true, status: 401 },
  { name: 'admin', ok: true, status: 302 }
];
const siteDown: Result[] = [{ name: 'site', ok: false, status: 0 }, ...up.slice(1)];

/** Runs `n` minutes of the same results from a state; returns every line texted. */
function minutes(start: Partial<State>, results: Result[], from: number, n: number) {
  let state = start;
  const lines: string[] = [];
  for (let i = 0; i < n; i++) {
    const out = decide(state, results, from + i * MIN);
    state = out.state;
    if (out.line) lines.push(out.line);
  }
  return { state, lines };
}

describe('outside watcher: when to text (RS-29)', () => {
  it('stays quiet while everything answers', () => {
    expect(minutes({}, up, T0, 10).lines).toEqual([]);
  });

  it('texts once after three failed minutes, not for a blip', () => {
    expect(minutes({}, siteDown, T0, 2).lines).toEqual([]);
    const { lines } = minutes({}, siteDown, T0, 10);
    expect(lines).toEqual(['Outside watcher: the site not answering for 3 minutes']);
  });

  it('a single blip between good runs resets the count', () => {
    let s = minutes({}, siteDown, T0, 2).state;
    s = decide(s, up, T0 + 2 * MIN).state;
    expect(minutes(s, siteDown, T0 + 3 * MIN, 2).lines).toEqual([]);
  });

  it('reminds hourly while down, then says when it is back', () => {
    const down = minutes({}, siteDown, T0, 65);
    expect(down.lines).toHaveLength(2);
    expect(down.lines[1]).toContain('(still down)');
    const back = decide(down.state, up, T0 + 65 * MIN);
    expect(back.line).toBe(
      'Outside watcher: robotsforall.org.za answers again after about 65 minutes'
    );
    expect(back.state.told).toBeNull();
  });

  it('names every check that is down', () => {
    const all = up.map((r) => ({ ...r, ok: false, status: 0 }));
    expect(minutes({}, all, T0, 3).lines[0]).toBe(
      'Outside watcher: the site, accounts (/db/), the back office not answering for 3 minutes'
    );
  });

  it('sends at most eight texts a day, and starts again the next day', () => {
    let state: Partial<State> = {};
    let texts = 0;
    for (let i = 0; i < 20; i++) {
      // Down for three minutes, up for one: a flapping site.
      const r = minutes(state, siteDown, T0 + i * 4 * MIN, 3);
      const back = decide(r.state, up, T0 + (i * 4 + 3) * MIN);
      texts += r.lines.length + (back.line ? 1 : 0);
      state = back.state;
    }
    expect(texts).toBe(w.DAILY_CAP);
    const tomorrow = minutes(state, siteDown, T0 + 24 * 60 * MIN, 3);
    expect(tomorrow.lines).toHaveLength(1);
  });
});

describe('outside watcher: the checks', () => {
  const answer =
    (status: number, body = '') =>
    () =>
      Promise.resolve(new Response(body, { status }));

  it('the site must answer 200 with our name', async () => {
    const [site] = w.checks({});
    expect(site.url).toBe('https://robotsforall.org.za/');
    expect(await w.runCheck(site, answer(200, '<title>Robots For All</title>'))).toEqual({
      name: 'site',
      ok: true,
      status: 200
    });
    expect((await w.runCheck(site, answer(200, 'Parked domain'))).ok).toBe(false);
    expect((await w.runCheck(site, answer(302))).ok).toBe(false);
  });

  it('/db/ and the back office pass below 500, fail on 5xx or no answer', async () => {
    const [, db, admin] = w.checks({});
    expect((await w.runCheck(db, answer(401))).ok).toBe(true);
    expect((await w.runCheck(db, answer(503))).ok).toBe(false);
    expect((await w.runCheck(admin, answer(302))).ok).toBe(true);
    expect(await w.runCheck(admin, () => Promise.reject(new Error('timeout')))).toEqual({
      name: 'admin',
      ok: false,
      status: 0
    });
  });

  it('sends the Access service token to the back office only when both parts are set', () => {
    expect(w.checks({ WATCH_ACCESS_ID: 'id' })[2].headers).toEqual({});
    const c = w.checks({ WATCH_ACCESS_ID: 'id', WATCH_ACCESS_SECRET: 's' });
    expect(c[2].headers).toEqual({ 'cf-access-client-id': 'id', 'cf-access-client-secret': 's' });
    expect(c[0].headers).toBeUndefined();
  });
});

describe('outside watcher: the text', () => {
  it('keeps only well-formed numbers', () => {
    expect(w.phones(' +27821234567, 0821, abc,27831234567 ')).toEqual([
      '27821234567',
      '27831234567'
    ]);
  });

  it('goes to Meta directly with the approved alert template, one line, no link', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fetcher = (url: string, init: { body: string }) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return Promise.resolve(new Response('{}', { status: 200 }));
    };
    const env = {
      WATCH_PHONES: '+27821234567,+27831234567',
      WHATSAPP_TOKEN: 't',
      WHATSAPP_PHONE_ID: '123'
    };
    expect(await w.send(env, 'Outside watcher: the site not answering', fetcher)).toBe(2);
    expect(calls[0]?.url).toBe('https://graph.facebook.com/v21.0/123/messages');
    expect(calls[0]?.body).toEqual({
      messaging_product: 'whatsapp',
      to: '27821234567',
      type: 'template',
      template: {
        name: 'admin_alert',
        language: { code: 'en' },
        components: [
          {
            type: 'body',
            parameters: [{ type: 'text', text: 'Outside watcher: the site not answering' }]
          }
        ]
      }
    });
  });

  it('sends nothing until the keys and numbers are set', async () => {
    const fetcher = () => Promise.reject(new Error('should not be called'));
    expect(await w.send({ WATCH_PHONES: '+27821234567' }, 'x', fetcher)).toBe(0);
    expect(await w.send({ WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_ID: '1' }, 'x', fetcher)).toBe(0);
  });

  it('texts owners without WhatsApp by SMS through BulkSMS (RS-g3b2)', async () => {
    const calls: { url: string; auth: string; body: { to: string; body: string } }[] = [];
    const fetcher = (url: string, init: RequestInit) => {
      calls.push({
        url,
        auth: new Headers(init.headers).get('authorization') ?? '',
        body: JSON.parse(String(init.body))
      });
      return Promise.resolve(new Response('[]', { status: 201 }));
    };
    const env = {
      WATCH_SMS_PHONES: '+27821234567, nope',
      BULKSMS_TOKEN_ID: 'id',
      BULKSMS_TOKEN_SECRET: 'secret'
    };
    expect(
      await w.send(env, 'Outside watcher: the site not answering for 3 minutes', fetcher)
    ).toBe(1);
    expect(calls).toEqual([
      {
        url: 'https://api.bulksms.com/v1/messages',
        auth: `Basic ${btoa('id:secret')}`,
        body: {
          to: '+27821234567',
          body: 'Robots For All: Outside watcher: the site not answering for 3 minutes',
          encoding: 'TEXT'
        }
      }
    ]);
    expect(await w.send({ WATCH_SMS_PHONES: '+27821234567' }, 'x', fetcher)).toBe(0);
  });
});

describe('outside watcher: a run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'watcher-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('keeps its state between runs and logs no number', async () => {
    const env = { WATCH_STATE: join(dir, 'state.json'), WATCH_PHONES: '+27821234567' };
    const fetcher = () => Promise.resolve(new Response('', { status: 502 }));
    const logged: string[] = [];
    const log = console.log;
    console.log = (s: string) => logged.push(s);
    try {
      for (let i = 0; i < 3; i++) expect(await w.main(env, T0 + i * MIN, fetcher)).toBe(1);
    } finally {
      console.log = log;
    }
    const state = JSON.parse(readFileSync(env.WATCH_STATE, 'utf8')) as State;
    expect(state.fails).toBe(3);
    expect(state.told).toBe(T0 + 2 * MIN);
    expect(logged[2]).toBe('site=down(502) db=down(502) admin=down(502) texted=0');
    expect(logged.join('\n')).not.toContain('2782');
  });
});
