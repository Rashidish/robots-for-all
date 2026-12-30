// Resilience and security RS-29 (RS-g4b2): the watcher outside Cloudflare. It runs every minute
// on the live sessions VPS (Domains.co.za, ADR-0022), loads the site, /db/ and the back office,
// and when they stop answering it texts the owners on WhatsApp through Meta directly, never
// through our Workers (which would be down with Cloudflare), and by SMS through BulkSMS for owners
// without WhatsApp (RS-g3b2). Nothing personal is logged: only check names, statuses and times.
//
// Usage (systemd timer, docs/watcher.md): node scripts/watcher/watch.mjs
// Settings come from the environment (an env file only root can read, written by the owner):
//   WATCH_SITE        https://robotsforall.org.za (the default)
//   WATCH_ADMIN       https://admin.robotsforall.org.za (the default)
//   WATCH_ACCESS_ID, WATCH_ACCESS_SECRET   optional Cloudflare Access service token for the back office
//   WATCH_STATE       state file (default /var/lib/rfa-watcher/state.json)
//   WATCH_PHONES      the owners' own numbers, comma separated (+27…)
//   WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_ADMIN_ALERT_TEMPLATE (default admin_alert)
//   WATCH_SMS_PHONES  the numbers of owners without WhatsApp, comma separated (+27…), by SMS
//   BULKSMS_TOKEN_ID, BULKSMS_TOKEN_SECRET   the BulkSMS API token (owner, 2026-12-30)
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

export const GRAPH = 'https://graph.facebook.com/v21.0';
export const BULKSMS = 'https://api.bulksms.com/v1/messages';
/** Failed runs in a row (one a minute) before anyone is told: one blip is not an outage. */
export const FAILS_BEFORE_ALERT = 3;
/** While still down, the owners are reminded at most once an hour. */
export const REMIND_MS = 60 * 60 * 1000;
/** At most this many texts per day in all (a flapping site must not flood the owners). */
export const DAILY_CAP = 8;
const TIMEOUT_MS = 10_000;

/** The three checks (RS-29). A check passes when it answers below 500 within ten seconds. */
export function checks(env) {
  const site = (env.WATCH_SITE || 'https://robotsforall.org.za').replace(/\/$/, '');
  const admin = (env.WATCH_ADMIN || 'https://admin.robotsforall.org.za').replace(/\/$/, '');
  const access =
    env.WATCH_ACCESS_ID && env.WATCH_ACCESS_SECRET
      ? {
          'cf-access-client-id': env.WATCH_ACCESS_ID,
          'cf-access-client-secret': env.WATCH_ACCESS_SECRET
        }
      : {};
  return [
    // The home page must be ours, not an error page from a host in front.
    { name: 'site', url: `${site}/`, expect: 200, contains: 'Robots For All' },
    // Signed out, Supabase Auth answers 401 or 403 through the Pages Function; 5xx means the
    // function or Supabase is down, and 503 that accounts are not set up (still an outage here).
    { name: 'db', url: `${site}/db/auth/v1/user` },
    // Without the service token this reaches Cloudflare Access only (a redirect to sign in);
    // with it, the back office's Worker itself.
    { name: 'admin', url: `${admin}/`, headers: access }
  ];
}

/** Runs one check: { name, ok, status } (status 0 when nothing answered). */
export async function runCheck(check, fetcher = fetch) {
  try {
    const res = await fetcher(check.url, {
      headers: { 'user-agent': 'RobotsForAll-Watcher/1', ...(check.headers ?? {}) },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    let ok = check.expect ? res.status === check.expect : res.status > 0 && res.status < 500;
    if (ok && check.contains) ok = (await res.text()).includes(check.contains);
    return { name: check.name, ok, status: res.status };
  } catch {
    return { name: check.name, ok: false, status: 0 };
  }
}

export const emptyState = () => ({ fails: 0, down: [], since: null, told: null, day: '', sent: 0 });

/**
 * The decision for one run, from the last state, this run's results and the time: the new state
 * and the line to text, if any. Pure, so the tests cover every turn.
 */
export function decide(prev, results, now) {
  const state = { ...emptyState(), ...prev };
  const day = new Date(now).toISOString().slice(0, 10);
  if (state.day !== day) Object.assign(state, { day, sent: 0 });
  const down = results.filter((r) => !r.ok).map((r) => r.name);
  let line = null;
  if (down.length === 0) {
    if (state.told !== null && state.since !== null) {
      const mins = Math.max(1, Math.round((now - state.since) / 60_000));
      line = `Outside watcher: robotsforall.org.za answers again after about ${mins} minutes`;
    }
    Object.assign(state, { fails: 0, down: [], since: null, told: null });
  } else {
    state.fails += 1;
    state.down = down;
    if (state.since === null) state.since = now;
    const due =
      state.fails >= FAILS_BEFORE_ALERT && (state.told === null || now - state.told >= REMIND_MS);
    if (due) {
      const mins = Math.max(1, Math.round((now - state.since) / 60_000) + 1);
      line =
        `Outside watcher: ${down.map(label).join(', ')} not answering for ${mins} minutes` +
        (state.told === null ? '' : ' (still down)');
      state.told = now;
    }
  }
  if (line !== null) {
    if (state.sent >= DAILY_CAP) line = null;
    else state.sent += 1;
  }
  return { state, line: line === null ? null : line.slice(0, 120) };
}

const label = (name) =>
  ({ site: 'the site', db: 'accounts (/db/)', admin: 'the back office' })[name];

/** The owners' numbers, digits only with the country code; anything else is dropped. */
export const phones = (s) =>
  (s ?? '')
    .split(',')
    .map((p) => p.trim().replace(/^\+/, ''))
    .filter((p) => /^\d{10,15}$/.test(p));

/** The same approved template the notify service uses for critical alerts (RS-g3b1). */
export const alertBody = (phone, line, template) => ({
  messaging_product: 'whatsapp',
  to: phone,
  type: 'template',
  template: {
    name: template,
    language: { code: 'en' },
    components: [{ type: 'body', parameters: [{ type: 'text', text: line }] }]
  }
});

/** Texts the line to every owner, on WhatsApp or by SMS; returns how many were accepted. */
export async function send(env, line, fetcher = fetch) {
  return (await sendWhatsApp(env, line, fetcher)) + (await sendSms(env, line, fetcher));
}

/** By SMS through BulkSMS to WATCH_SMS_PHONES (RS-g3b2); returns how many BulkSMS accepted. */
export async function sendSms(env, line, fetcher = fetch) {
  const to = phones(env.WATCH_SMS_PHONES);
  if (!env.BULKSMS_TOKEN_ID || !env.BULKSMS_TOKEN_SECRET || to.length === 0) return 0;
  const auth = Buffer.from(`${env.BULKSMS_TOKEN_ID}:${env.BULKSMS_TOKEN_SECRET}`).toString(
    'base64'
  );
  let sent = 0;
  for (const phone of to) {
    try {
      const res = await fetcher(BULKSMS, {
        method: 'POST',
        headers: { authorization: `Basic ${auth}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          to: `+${phone}`,
          body: `Robots For All: ${line}`,
          encoding: 'TEXT'
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      if (res.ok) sent += 1;
    } catch {
      // Counted as not sent; the next reminder tries again.
    }
  }
  return sent;
}

async function sendWhatsApp(env, line, fetcher) {
  const to = phones(env.WATCH_PHONES);
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID || to.length === 0) return 0;
  const template = env.WHATSAPP_ADMIN_ALERT_TEMPLATE || 'admin_alert';
  let sent = 0;
  for (const phone of to) {
    try {
      const res = await fetcher(`${GRAPH}/${env.WHATSAPP_PHONE_ID}/messages`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify(alertBody(phone, line, template)),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      if (res.ok) sent += 1;
    } catch {
      // Counted as not sent; the next reminder tries again.
    }
  }
  return sent;
}

function readState(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return emptyState();
  }
}

function writeState(path, state) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(state));
  renameSync(`${path}.tmp`, path);
}

/** One run: check, decide, text, save. Returns the exit code (1 while something is down). */
export async function main(env = process.env, now = Date.now(), fetcher = fetch) {
  const path = env.WATCH_STATE || '/var/lib/rfa-watcher/state.json';
  const results = await Promise.all(checks(env).map((c) => runCheck(c, fetcher)));
  const { state, line } = decide(readState(path), results, now);
  let sent = 0;
  if (line !== null) sent = await send(env, line, fetcher);
  writeState(path, state);
  console.log(
    results.map((r) => `${r.name}=${r.ok ? 'ok' : 'down'}(${r.status})`).join(' ') +
      (line === null ? '' : ` texted=${sent}`)
  );
  return results.every((r) => r.ok) ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main();
}
