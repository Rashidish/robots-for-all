// Access and profile AP-b4a: an adult's one-time code by WhatsApp through Supabase's Send SMS hook,
// with a fake database answer and a fake Meta Cloud API.
import { describe, expect, it } from 'vitest';
import { authCodeBody, hookSignatureOk, readHook, receiveAuthCode } from './auth-code';
import { handle, type Env } from './handler';

const KEY = btoa('a hook secret of thirty-two bytes!');
const SECRET = `v1,whsec_${KEY}`;
const NOW = Date.parse('2027-01-16T10:00:00Z');
const body = JSON.stringify({ user: { id: 'u1', phone: '27821234567' }, sms: { otp: '123456' } });

async function sign(raw: string, id = 'msg_1', seconds = Math.floor(NOW / 1000), key = KEY) {
  const hmac = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(atob(key), (c) => c.charCodeAt(0)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(`${id}.${seconds}.${raw}`))
  );
  return new Headers({
    'webhook-id': id,
    'webhook-timestamp': String(seconds),
    'webhook-signature': `v1,${btoa(String.fromCharCode(...mac))}`,
    'content-type': 'application/json'
  });
}

const env = {
  AUTH_HOOK_SECRET: SECRET,
  WHATSAPP_AUTH_TEMPLATE: 'rfa_sign_in_code',
  WHATSAPP_TOKEN: 'token',
  WHATSAPP_PHONE_ID: '123'
};

function fakeMeta(status = 200) {
  const sent: { url: string; body: unknown }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status });
  }) as unknown as typeof fetch;
  return { sent, fetcher };
}

const request = async (raw = body, headers?: Headers) =>
  new Request('https://robotsforall.org.za/notify/auth/code', {
    method: 'POST',
    headers: headers ?? (await sign(raw)),
    body: raw
  });

describe('the Send SMS hook signature (Standard Webhooks)', () => {
  it('accepts a good signature and refuses a wrong, old or missing one', async () => {
    expect(await hookSignatureOk(SECRET, await sign(body), body, NOW)).toBe(true);
    expect(await hookSignatureOk(SECRET, await sign(body), `${body} `, NOW)).toBe(false);
    expect(
      await hookSignatureOk(SECRET, await sign(body, 'msg_1', NOW / 1000 - 600), body, NOW)
    ).toBe(false);
    expect(
      await hookSignatureOk(SECRET, await sign(body, 'msg_1', NOW / 1000, btoa('other')), body, NOW)
    ).toBe(false);
    expect(await hookSignatureOk(undefined, await sign(body), body, NOW)).toBe(false);
    expect(await hookSignatureOk(SECRET, new Headers(), body, NOW)).toBe(false);
  });
});

describe('reading the hook', () => {
  it('takes the number and the code, and nothing that is not one', () => {
    expect(readHook(body)).toEqual({ phone: '27821234567', code: '123456' });
    expect(readHook('{"user":{"phone":"12"},"sms":{"otp":"123456"}}')).toBeNull();
    expect(readHook('{"user":{"phone":"27821234567"},"sms":{"otp":"<b>"}}')).toBeNull();
    expect(readHook('not json')).toBeNull();
  });

  it('sends the code in the body and on the copy-code button', () => {
    expect(authCodeBody('27821234567', '123456', 'rfa_sign_in_code', 'en')).toEqual({
      messaging_product: 'whatsapp',
      to: '27821234567',
      type: 'template',
      template: {
        name: 'rfa_sign_in_code',
        language: { code: 'en' },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: '123456' }] },
          {
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [{ type: 'text', text: '123456' }]
          }
        ]
      }
    });
  });
});

describe('sending the code (AP-b4a)', () => {
  it('sends one approved template when the database says yes', async () => {
    const meta = fakeMeta();
    const asked: string[] = [];
    const res = await receiveAuthCode(
      await request(),
      env,
      meta.fetcher,
      async (p) => (asked.push(p), true),
      NOW
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
    expect(asked).toEqual(['27821234567']);
    expect(meta.sent).toHaveLength(1);
    expect(meta.sent[0]?.url).toBe('https://graph.facebook.com/v21.0/123/messages');
  });

  it('refuses while the switch is off or the number had too many codes', async () => {
    const meta = fakeMeta();
    const res = await receiveAuthCode(await request(), env, meta.fetcher, async () => false, NOW);
    expect(res.status).toBe(429);
    expect(meta.sent).toHaveLength(0);
  });

  it('refuses an unsigned call before asking the database', async () => {
    const meta = fakeMeta();
    let asked = false;
    const res = await receiveAuthCode(
      await request(body, new Headers({ 'content-type': 'application/json' })),
      env,
      meta.fetcher,
      async () => (asked = true),
      NOW
    );
    expect(res.status).toBe(401);
    expect(asked).toBe(false);
    expect(meta.sent).toHaveLength(0);
  });

  it('sends nothing until the template is set', async () => {
    const meta = fakeMeta();
    const res = await receiveAuthCode(
      await request(),
      { ...env, WHATSAPP_AUTH_TEMPLATE: '' },
      meta.fetcher,
      async () => true,
      NOW
    );
    expect(res.status).toBe(503);
    expect(meta.sent).toHaveLength(0);
  });

  it('tells Supabase when Meta refused or was busy', async () => {
    const refused = await receiveAuthCode(
      await request(),
      env,
      fakeMeta(400).fetcher,
      async () => true,
      NOW
    );
    expect(refused.status).toBe(400);
    const busy = await receiveAuthCode(
      await request(),
      env,
      fakeMeta(503).fetcher,
      async () => true,
      NOW
    );
    expect(busy.status).toBe(503);
  });

  it('is served at /notify/auth/code and asks whatsapp_code_may_send', async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(url);
      return url.includes('/rpc/')
        ? new Response('false', { status: 200 })
        : new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    const fullEnv: Env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 's', ...env };
    // Signed for now: handle() checks against the real clock.
    const now = Math.floor(Date.now() / 1000);
    const res = await handle(
      new Request('https://robotsforall.org.za/notify/auth/code', {
        method: 'POST',
        headers: await sign(body, 'msg_2', now),
        body
      }),
      fullEnv,
      { fetch: fetcher }
    );
    expect(res.status).toBe(429);
    expect(calls).toEqual(['https://db.test/rest/v1/rpc/whatsapp_code_may_send']);
  });
});
