// The parent messaging service with a fake database and a fake Meta Cloud API (spec PE-8 to PE-12).
import { describe, expect, it } from 'vitest';
import {
  type Env,
  handle,
  linkFor,
  messageBody,
  sendDistrictMail,
  sendDue,
  sendFoundationReportMail,
  sendNewsletterAlerts,
  sendNewsletterAlertsWhatsApp,
  sendNewsletterConfirmations,
  sendNewsletterInvites,
  sendNewsletterRegister,
  sendNewsletterIssues,
  sendNewsletterIssuesWhatsApp,
  sendNewsletterWhatsApp,
  sendSponsorMail,
  type Template,
  whatsappTemplate
} from './handler';
import en from '../../../content/i18n/en.json';
import { type DistrictDue, districtEmail } from './district';
import {
  confirmEmail,
  subscriberAlertEmail,
  subscriberEmail,
  testEmail,
  whatsappConfirmBody,
  whatsappIssueBody
} from './newsletter';
import { type SponsorDue, sponsorEmail } from './sponsor';
import { type FoundationReportDue, foundationReportEmail } from './foundation';
import {
  libraryPayload,
  listenPayload,
  newsletterYes,
  readLibraryPayload,
  readPayload,
  readWebhook,
  replyPayload,
  signatureOk,
  whatsappBody
} from './whatsapp';

// Midday in South Africa: outside quiet hours.
const NOON = new Date('2027-01-16T10:00:00Z');
const MSG = '11111111-2222-4333-8444-555555555555';
const env: Env = {
  SUPABASE_URL: 'https://db.test',
  SUPABASE_SERVICE_KEY: 'service',
  WHATSAPP_TOKEN: 'token',
  WHATSAPP_PHONE_ID: '123',
  WHATSAPP_APP_SECRET: 'secret',
  WHATSAPP_VERIFY_TOKEN: 'verify',
  SITE_URL: 'https://robotsforall.org.za'
};
const due = (channel: string, extra: Record<string, unknown> = {}) => ({
  id: `d-${channel}`,
  message_id: MSG,
  channel,
  kind: 'question',
  phone: '+27821234567',
  email: null,
  body: 'What did the crank do?',
  language: 'en',
  lesson_id: 'p1-crank-01',
  nickname: null,
  ...extra
});

/** A fake world: the database's queue (one round), Meta's API, and every call made. */
const templates: Template[] = [
  {
    kind: 'question',
    language: 'en',
    body: '{question} {link}',
    whatsapp_name: 'weekly_question',
    whatsapp_ok: true
  },
  {
    kind: 'notice',
    language: 'en',
    body: 'News: {question}',
    whatsapp_name: 'notice_v1',
    whatsapp_ok: false
  }
];
function fake(
  queue: unknown[][],
  meta: (body: unknown) => Response = () => okMeta(),
  on = ['whatsapp', 'sms']
) {
  const calls: { url: string; body: unknown }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, body });
    if (url.endsWith('/rpc/notify_config'))
      return Response.json({ channels: on, quiet_from: 19, quiet_to: 7, per_parent_week: 1 });
    if (url.endsWith('/rpc/notify_templates')) return Response.json(templates);
    if (url.endsWith('/rpc/notify_due'))
      return new Response(JSON.stringify(queue.shift() ?? []), { status: 200 });
    if (url.endsWith('/rpc/notify_library_reply')) return Response.json('shared');
    if (url.startsWith('https://db.test/')) return new Response('null', { status: 200 });
    if (url.startsWith('https://graph.facebook.com/')) return meta(body);
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  return { calls, deps: { fetch: fetcher } };
}
const okMeta = () =>
  new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 });
const results = (calls: { url: string; body: unknown }[]) =>
  calls.filter((c) => c.url.endsWith('/rpc/notify_result')).map((c) => c.body);

async function sign(raw: string, secret = 'secret') {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  return `sha256=${Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}
const webhook = async (payload: unknown, signature?: string) => {
  const raw = JSON.stringify(payload);
  return new Request('https://robotsforall.org.za/notify/whatsapp', {
    method: 'POST',
    headers: { 'x-hub-signature-256': signature ?? (await sign(raw)) },
    body: raw
  });
};
const incoming = (message: Record<string, unknown>) => ({
  entry: [{ changes: [{ value: { messages: [{ from: '27821234567', ...message }] } }] }]
});

/** What newsletter_channel_on answers in the newsletter tests (MOD-g4an, MOD-g4ao). */
let channel = 'true';
describe('sending (PE-8 to PE-12)', () => {
  it('sends the weekly question as an approved template with three reply buttons', async () => {
    const { calls, deps } = fake([[due('whatsapp')]]);
    expect(await sendDue(env, deps, 50, NOON)).toBe(1);
    const meta = calls.find((c) => c.url === 'https://graph.facebook.com/v21.0/123/messages');
    expect(meta?.body).toMatchObject({
      messaging_product: 'whatsapp',
      to: '27821234567',
      type: 'template',
      template: { name: 'weekly_question', language: { code: 'en' } }
    });
    const buttons = (
      meta?.body as {
        template: { components: { type: string; parameters: { payload?: string }[] }[] };
      }
    ).template.components.filter((c) => c.type === 'button');
    expect(buttons.map((b) => b.parameters[0]?.payload)).toEqual([
      `r:did_it:${MSG}`,
      `r:not_yet:${MSG}`,
      `r:help:${MSG}`
    ]);
    expect(results(calls)).toEqual([
      { p_id: 'd-whatsapp', p_ok: true, p_provider_id: 'wamid.1', p_error: null, p_final: false }
    ]);
  });

  it('links to the family page in the parent’s language', () => {
    expect(linkFor(env, { kind: 'question', lesson_id: 'p1-crank-01', language: 'zu' })).toBe(
      'https://robotsforall.org.za/zu/home/p1-crank-01/'
    );
    expect(linkFor(env, { kind: 'plan', lesson_id: null, language: 'zu' })).toBe(
      'https://robotsforall.org.za/zu/plan/'
    );
    expect(linkFor(env, { kind: 'report', lesson_id: null, language: 'zu' })).toBe(
      'https://robotsforall.org.za/zu/report/'
    );
    expect(linkFor(env, { kind: 'event_names', lesson_id: null, language: 'en' })).toBe(
      'https://robotsforall.org.za/account/'
    );
    expect(linkFor(env, { kind: 'live', lesson_id: null, language: 'en' })).toBe(
      'https://robotsforall.org.za/live/'
    );
    expect(linkFor(env, { kind: 'badge', lesson_id: null, language: 'en' })).toBe(
      'https://robotsforall.org.za/account/'
    );
  });

  it('a channel that is off, or has no provider yet, fails for good so the next is tried', async () => {
    const { calls, deps } = fake([[due('sms'), due('email')]]);
    await sendDue(env, deps, 50, NOON);
    expect(results(calls)).toEqual([
      { p_id: 'd-sms', p_ok: false, p_provider_id: null, p_error: 'not set up', p_final: true },
      {
        p_id: 'd-email',
        p_ok: false,
        p_provider_id: null,
        p_error: 'switched off or over cap',
        p_final: true
      }
    ]);
    expect(calls.some((c) => c.url.startsWith('https://graph.facebook.com/'))).toBe(false);
  });

  it('a busy provider gets one more try; a refused number does not', async () => {
    let status = 503;
    const { calls, deps } = fake([[due('whatsapp')], [due('whatsapp')]], () =>
      Response.json({ error: { code: 131026 } }, { status })
    );
    await sendDue(env, deps, 50, NOON);
    expect(results(calls).map((r) => (r as { p_final: boolean }).p_final)).toEqual([false, false]);
    status = 400;
    const two = fake([[due('whatsapp')]], () =>
      Response.json({ error: { code: 131026 } }, { status })
    );
    await sendDue(env, two.deps, 50, NOON);
    expect(results(two.calls)).toEqual([
      {
        p_id: 'd-whatsapp',
        p_ok: false,
        p_provider_id: null,
        p_error: 'http 400 131026',
        p_final: true
      }
    ]);
  });

  it('on Meta’s test number, sends only to the listed test recipients (PE-8b)', async () => {
    const { calls, deps } = fake([
      [due('whatsapp'), due('whatsapp', { id: 'd-2', phone: '+27820000001' })]
    ]);
    await sendDue(
      { ...env, WHATSAPP_TEST_RECIPIENTS: '+27820000001, +27820000002' },
      deps,
      50,
      NOON
    );
    expect(results(calls).map((r) => (r as { p_error: string | null }).p_error)).toEqual([
      'not a test recipient',
      null
    ]);
    expect(calls.filter((c) => c.url.startsWith('https://graph.facebook.com/'))).toHaveLength(1);
  });

  it('uses the reviewed template Meta approved, in the language or else English (PE-15)', () => {
    const zu: Template = {
      kind: 'question',
      language: 'zu',
      body: '{question} {link}',
      whatsapp_name: 'weekly_question_zu',
      whatsapp_ok: true
    };
    expect(whatsappTemplate([...templates, zu], 'question', 'zu')).toEqual({
      name: 'weekly_question_zu',
      language: 'zu'
    });
    expect(whatsappTemplate(templates, 'question', 'zu')).toEqual({
      name: 'weekly_question',
      language: 'en'
    });
    // Waiting for Meta: not sent by WhatsApp.
    expect(whatsappTemplate(templates, 'notice', 'en')).toBeNull();
  });

  it('a kind with no approved template is not sent by WhatsApp', async () => {
    const { calls, deps } = fake([[due('whatsapp', { kind: 'badge', lesson_id: null })]]);
    await sendDue(env, deps, 50, NOON);
    expect(results(calls)[0]).toMatchObject({ p_ok: false, p_error: 'no template', p_final: true });
  });

  it('never puts the nickname or more than the body and link in the template', () => {
    const body = whatsappBody({
      id: 'd',
      message_id: MSG,
      kind: 'question',
      phone: '+27821234567',
      body: 'Q?',
      language: 'en',
      link: 'https://robotsforall.org.za/home/p1-crank-01/',
      nickname: 'Bee',
      template: { name: 'weekly_question', language: 'en' }
    });
    expect(JSON.stringify(body)).not.toContain('Bee');
  });

  it('gives a waiting project share its two buttons (PL-a3b)', () => {
    const body = whatsappBody({
      id: 'd',
      message_id: MSG,
      kind: 'library_share',
      phone: '+27821234567',
      body: 'Waving rhino',
      language: 'en',
      link: 'https://robotsforall.org.za/account/',
      nickname: null,
      template: { name: 'library_approval', language: 'en' }
    });
    const buttons = body.template.components.slice(1) as {
      parameters: { payload: string }[];
    }[];
    expect(buttons.map((b) => b.parameters[0]?.payload)).toEqual([`l:yes:${MSG}`, `l:no:${MSG}`]);
  });
});

describe('the WhatsApp webhook', () => {
  it('answers Meta’s check only with the right token', async () => {
    const check = (token: string) =>
      handle(
        new Request(
          `https://robotsforall.org.za/notify/whatsapp?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`
        ),
        env,
        fake([]).deps
      );
    const ok = await check('verify');
    expect([ok.status, await ok.text()]).toEqual([200, '42']);
    expect((await check('wrong')).status).toBe(403);
  });

  it('refuses a delivery without Meta’s signature', async () => {
    const { calls, deps } = fake([]);
    const res = await handle(
      await webhook(incoming({ type: 'text', text: { body: 'STOP' } }), 'sha256=00'),
      env,
      deps
    );
    expect(res.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('counts a reply button and passes on statuses', async () => {
    const { calls, deps } = fake([]);
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [{ id: 'wamid.1', status: 'read' }],
                messages: [
                  {
                    from: '27821234567',
                    type: 'button',
                    button: { payload: replyPayload('help', MSG) }
                  }
                ]
              }
            }
          ]
        }
      ]
    };
    expect((await handle(await webhook(payload), env, deps)).status).toBe(200);
    expect(calls.map((c) => [c.url.replace('https://db.test/rest/v1/rpc/', ''), c.body])).toEqual([
      ['notify_status', { p_provider_id: 'wamid.1', p_status: 'read', p_error: null }],
      ['notify_reply', { p_message: MSG, p_phone: '+27821234567', p_reply: 'help' }]
    ]);
  });

  it('STOP stops WhatsApp at once and says so; other words get "use the buttons" and are not kept', async () => {
    const { calls, deps } = fake([]);
    await handle(await webhook(incoming({ type: 'text', text: { body: ' Stop ' } })), env, deps);
    expect(calls[0]).toEqual({
      url: 'https://db.test/rest/v1/rpc/notify_stop',
      body: { p_phone: '+27821234567', p_channel: 'whatsapp' }
    });
    // Any newsletter on that number stops too (NL-a2b).
    expect(calls[1]).toEqual({
      url: 'https://db.test/rest/v1/rpc/newsletter_stop_whatsapp',
      body: { p_phone: '+27821234567' }
    });
    expect(JSON.stringify(calls[2]?.body)).toContain('any more');
    const other = fake([]);
    await handle(
      await webhook(incoming({ type: 'text', text: { body: 'My child is Bee Dlamini' } })),
      env,
      other.deps
    );
    expect(other.calls).toHaveLength(1);
    expect(other.calls[0]?.url).toContain('graph.facebook.com');
    expect(JSON.stringify(other.calls[0]?.body)).not.toContain('Dlamini');
  });

  it('a project share button makes the decision and says what happened (PL-a3b)', async () => {
    const { calls, deps } = fake([]);
    const res = await handle(
      await webhook(incoming({ type: 'button', button: { payload: libraryPayload(true, MSG) } })),
      env,
      deps
    );
    expect(res.status).toBe(200);
    expect(calls[0]).toEqual({
      url: 'https://db.test/rest/v1/rpc/notify_library_reply',
      body: { p_message: MSG, p_phone: '+27821234567', p_yes: true }
    });
    expect(calls[1]?.url).toContain('graph.facebook.com');
    expect(JSON.stringify(calls[1]?.body)).toContain('goes to our checks');
    expect(readLibraryPayload(`l:no:${MSG}`)).toEqual({ yes: false, messageId: MSG });
    expect(readLibraryPayload(`l:maybe:${MSG}`)).toBeNull();
  });

  it('reads only well-formed payloads and numbers', () => {
    expect(readPayload(`r:did_it:${MSG}`)).toEqual({ reply: 'did_it', messageId: MSG });
    expect(readPayload(`r:delete:${MSG}`)).toBeNull();
    expect(readWebhook(incoming({ from: 'abc', type: 'text', text: { body: 'STOP' } }))).toEqual(
      []
    );
    expect(readWebhook(null)).toEqual([]);
  });

  it('checks signatures in constant form', async () => {
    expect(await signatureOk('secret', 'x', await sign('x'))).toBe(true);
    expect(await signatureOk('secret', 'x', await sign('y'))).toBe(false);
    expect(await signatureOk('', 'x', await sign('x'))).toBe(false);
  });

  it('records a Cloudflare alert webhook once its secret is set (RS-g4b1)', async () => {
    const req = () =>
      new Request('https://robotsforall.org.za/notify/alerts/webhook', {
        method: 'POST',
        headers: { 'cf-webhook-auth': 'hook' },
        body: JSON.stringify({ alert_type: 'workers_alert', name: 'Worker failing' })
      });
    const off = fake([]);
    expect((await handle(req(), env, off.deps)).status).toBe(404);
    expect(off.calls).toEqual([]);
    const on = fake([]);
    expect((await handle(req(), { ...env, ALERT_WEBHOOK_SECRET: 'hook' }, on.deps)).status).toBe(
      204
    );
    expect(on.calls).toEqual([
      {
        url: 'https://db.test/rest/v1/rpc/intake_alert',
        body: {
          p_kind: 'critical',
          p_sender_domain: 'cloudflare-webhook',
          p_subject: 'workers alert: Worker failing'
        }
      }
    ]);
  });

  it('answers nothing else', async () => {
    expect(
      (await handle(new Request('https://robotsforall.org.za/notify/'), env, fake([]).deps)).status
    ).toBe(404);
  });
});

describe('badge notes (PE-18)', () => {
  it('turns the badge id into words in the parent’s language', () => {
    expect(messageBody({ kind: 'badge', body: 'home-builder', language: 'en' })).toBe(
      'Well done! You earned a badge: Home Builder'
    );
    expect(messageBody({ kind: 'badge', body: 'home-builder', language: 'zu' })).toContain(
      'Umakhi Wasekhaya'
    );
    expect(messageBody({ kind: 'question', body: 'Why?', language: 'en' })).toBe('Why?');
    expect(messageBody({ kind: 'event_names', body: 'Club Championship', language: 'en' })).toBe(
      "An event asks to show your child's name. Say Yes or No on your account page. No answer means no. Event: Club Championship"
    );
    expect(messageBody({ kind: 'library_share', body: 'Waving rhino', language: 'en' })).toBe(
      'Your child wants to share a project in the community library. Is it OK to share it? Project: Waving rhino'
    );
    // A child's maker badge (project library PL-e3a).
    expect(messageBody({ kind: 'badge', body: 'level-builder', language: 'en' })).toBe(
      'Well done! Your child earned a badge: Builder'
    );
  });
});

describe("the district's emails (ASM-3b)", () => {
  const row = {
    id: 'r1',
    kind: 'request',
    email: 'adviser@district.gov.za',
    token: 'abc123',
    school: 'Sizwe Primary',
    expires_at: '2027-02-15T10:00:00Z'
  };
  const fakeDb = (rows: unknown[]) => {
    const calls: { fn: string; body: Record<string, unknown> }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> });
      return new Response(fn === 'district_mail_due' ? JSON.stringify(rows) : '', { status: 200 });
    }) as typeof globalThis.fetch;
    return { calls, fetch };
  };

  it('writes the link and its expiry into a plain-text email', () => {
    const m = districtEmail(row as DistrictDue, 'https://robotsforall.org.za/', en);
    expect(m.subject).toContain('Sizwe Primary');
    expect(m.text).toContain('https://robotsforall.org.za/district/#abc123');
    expect(m.text).toContain('2027-02-15');
    expect(m.text).not.toMatch(/<|\{/);
    const r = districtEmail({ ...row, kind: 'reminder_7' } as DistrictDue, 'https://x.test', en);
    expect(r.subject).not.toBe(m.subject);
  });

  it('marks an email sent only when it went; without a provider it stays queued', async () => {
    const db = fakeDb([row]);
    expect(await sendDistrictMail(env, { fetch: db.fetch })).toBe(0);
    expect(db.calls.map((c) => c.fn)).toEqual(['district_mail_due']);
    const sent: { to: string }[] = [];
    const db2 = fakeDb([row]);
    const n = await sendDistrictMail(env, {
      fetch: db2.fetch,
      email: (m) => {
        sent.push(m);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(sent.map((m) => m.to)).toEqual(['adviser@district.gov.za']);
    expect(db2.calls.at(-1)).toEqual({
      fn: 'district_mail_sent',
      body: { p_id: 'r1', p_kind: 'request' }
    });
  });
});

describe("the sponsor's thank-you (KS-d3)", () => {
  const row: SponsorDue = {
    id: 'k1',
    email: 'sponsor@example.org',
    school: 'Sunrise Primary',
    kit: 'Rhino kit',
    qty: 3,
    learners: 90,
    reference: 'O-2026-ABCDEF',
    delivered_at: '2026-12-09T10:00:00Z'
  };

  it('names the school, kits, learners and order in plain text', () => {
    const m = sponsorEmail(row, 'https://robotsforall.org.za/', en);
    expect(m.subject).toContain('Sunrise Primary');
    expect(m.text).toContain('3 × Rhino kit');
    expect(m.text).toContain('90 learners');
    expect(m.text).toContain('O-2026-ABCDEF');
    expect(m.text).toContain('https://robotsforall.org.za/sponsor/kits/');
    expect(m.text).not.toMatch(/<|\{/);
  });

  it('marks a sponsor told only once the email went', async () => {
    const calls: { fn: string; body: unknown }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(fn === 'sponsor_mail_due' ? JSON.stringify([row]) : '', { status: 200 });
    }) as typeof globalThis.fetch;
    const failed = await sendSponsorMail(env, {
      fetch,
      email: () => Promise.resolve({ ok: false, error: 'down', final: false })
    });
    expect(failed).toBe(0);
    expect(calls.map((c) => c.fn)).toEqual(['sponsor_mail_due']);
    const sent: string[] = [];
    const n = await sendSponsorMail(env, {
      fetch,
      email: (m) => {
        sent.push(m.to);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(sent).toEqual(['sponsor@example.org']);
    expect(calls.at(-1)).toEqual({ fn: 'sponsor_mail_sent', body: { p_id: 'k1' } });
  });
});

describe('newsletter confirmation emails (NL-a2a)', () => {
  const row = { id: 'n1', email: 'teacher@example.org', language: 'en', token: 'abc123' };

  it('carries the one confirmation link, in plain text', () => {
    const m = confirmEmail(row, 'https://robotsforall.org.za/', { en });
    expect(m.text).toContain('https://robotsforall.org.za/newsletter/#confirm=abc123');
    expect(m.text).not.toMatch(/<|\{/);
    const other = confirmEmail({ ...row, language: 'xh' }, 'https://x.test', { en });
    expect(other.subject).toBe(m.subject);
  });

  it('marks an email sent only once it went', async () => {
    const calls: { fn: string; body: unknown }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/rpc/newsletter_channel_on')) return new Response(channel);
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(fn === 'newsletter_confirm_due' ? JSON.stringify([row]) : '', {
        status: 200
      });
    }) as typeof globalThis.fetch;
    expect(await sendNewsletterConfirmations(env, { fetch })).toBe(0);
    expect(calls.map((c) => c.fn)).toEqual(['newsletter_confirm_due']);
    const n = await sendNewsletterConfirmations(env, {
      fetch,
      email: () => Promise.resolve({ ok: true, providerId: null })
    });
    expect(n).toBe(1);
    expect(calls.at(-1)).toEqual({ fn: 'newsletter_confirm_mailed', body: { p_id: 'n1' } });
  });
});

describe('newsletter on WhatsApp (NL-a2b)', () => {
  const token = 'f'.repeat(32);
  const row = { id: 'w1', phone: '+27821234567', language: 'zu', token };
  const wa = {
    ...env,
    WHATSAPP_TOKEN: 'test',
    WHATSAPP_PHONE_ID: '123',
    WHATSAPP_NEWSLETTER_TEMPLATE: 'newsletter_confirm',
    WHATSAPP_NEWSLETTER_LANGUAGES: 'en'
  };

  it('sends the template with one "Yes, subscribe" button, in English until approved in zu', () => {
    const body = whatsappConfirmBody(row, 'newsletter_confirm', ['en'], newsletterYes(token));
    expect(body.to).toBe('27821234567');
    expect(body.template.language.code).toBe('en');
    expect(body.template.components).toEqual([
      {
        type: 'button',
        sub_type: 'quick_reply',
        index: '0',
        parameters: [{ type: 'payload', payload: `n:yes:${token}` }]
      }
    ]);
    expect(
      whatsappConfirmBody(row, 'newsletter_confirm', ['en', 'zu'], 'x').template.language.code
    ).toBe('zu');
  });

  it('sends nothing until the template is set up; marks a sent one', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/rpc/newsletter_channel_on')) return new Response(channel);
      calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
      const fn = String(url).split('/rpc/')[1] ?? '';
      if (fn === 'newsletter_whatsapp_due') return new Response(JSON.stringify([row]));
      if (new URL(String(url)).hostname === 'graph.facebook.com')
        return new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }));
      return new Response('');
    }) as typeof globalThis.fetch;
    expect(await sendNewsletterWhatsApp(env, { fetch })).toBe(0);
    expect(calls).toEqual([]);
    expect(await sendNewsletterWhatsApp(wa, { fetch })).toBe(1);
    expect(calls.map((c) => c.url.split('/').pop())).toEqual([
      'newsletter_whatsapp_due',
      'messages',
      'newsletter_confirm_mailed'
    ]);
  });

  it('reads the button and STOP from the webhook', () => {
    const hook = (message: Record<string, unknown>) =>
      readWebhook({ entry: [{ changes: [{ value: { messages: [message] } }] }] });
    expect(hook({ from: '27821234567', button: { payload: `n:yes:${token}` } })).toEqual([
      { kind: 'newsletter', phone: '+27821234567', token }
    ]);
    expect(hook({ from: '27821234567', button: { payload: 'n:yes:nope' } })).toEqual([
      { kind: 'other', phone: '+27821234567' }
    ]);
    expect(hook({ from: '27821234567', text: { body: 'STOP' } })).toEqual([
      { kind: 'stop', phone: '+27821234567' }
    ]);
  });
});

describe('the newsletter by email (NL-b2)', () => {
  const edition = { title: 'December news', blocks: [{ type: 'text' as const, text: 'Hi' }] };
  const issueRow = {
    issue: 'i1',
    subscriber: 's1',
    email: 'teacher@example.org',
    language: 'xh',
    unsubscribe_token: 'u'.repeat(32),
    month: '2026-12',
    edition
  };

  it('carries the unsubscribe link in the text and the List-Unsubscribe header', () => {
    const m = subscriberEmail(issueRow, 'https://robotsforall.org.za', { en });
    const leave = `https://robotsforall.org.za/newsletter/#unsubscribe=${'u'.repeat(32)}`;
    expect(m.headers['List-Unsubscribe']).toBe(`<${leave}>`);
    expect(m.text).toContain(leave);
    expect(m.subject).toBe('December news');
    expect(m.text).toContain(
      'Read it on the site: https://robotsforall.org.za/xh/newsletter/2026-12/'
    );
    const test = testEmail(
      { id: 't1', email: 'me@example.org', language: 'en', month: '2026-12', edition },
      'https://robotsforall.org.za',
      { en }
    );
    expect(test.subject).toBe('[Test] December news');
  });

  it('sends tests, then the batch; a bounce is recorded, "not set up" waits', async () => {
    const calls: { fn: string; body: unknown }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/rpc/newsletter_channel_on')) return new Response(channel);
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) });
      if (fn === 'newsletter_tests_due') return new Response('[]');
      if (fn === 'newsletter_send_due')
        return new Response(JSON.stringify([issueRow, { ...issueRow, subscriber: 's2' }]));
      return new Response('');
    }) as typeof globalThis.fetch;
    expect(await sendNewsletterIssues(env, { fetch })).toBe(0);
    expect(calls.map((c) => c.fn)).toEqual(['newsletter_tests_due', 'newsletter_send_due']);
    calls.length = 0;
    const results = [
      { ok: false as const, final: true, error: 'http 550' },
      { ok: true as const, providerId: null }
    ];
    const n = await sendNewsletterIssues(env, {
      fetch,
      email: () => Promise.resolve(results.shift() ?? { ok: true, providerId: null })
    });
    expect(n).toBe(1);
    expect(calls.filter((c) => c.fn === 'newsletter_sent').map((c) => c.body)).toEqual([
      { p_issue: 'i1', p_subscriber: 's1', p_ok: false },
      { p_issue: 'i1', p_subscriber: 's2', p_ok: true }
    ]);
  });
});

describe('the newsletter channels switched off (MOD-g4an, MOD-g4ao)', () => {
  it('sends tests to staff but nothing to subscribers by email, and nothing on WhatsApp', async () => {
    const calls: string[] = [];
    const fetch = (async (url: string) => {
      const fn = String(url).split('/rpc/')[1] ?? String(url);
      calls.push(fn);
      if (fn === 'newsletter_channel_on') return new Response('false');
      if (fn === 'newsletter_tests_due')
        return new Response(
          JSON.stringify([
            {
              id: 't1',
              email: 'me@example.org',
              language: 'en',
              month: '2026-12',
              edition: { title: 'December news', blocks: [] }
            }
          ])
        );
      return new Response('[]');
    }) as typeof globalThis.fetch;
    const email = () => Promise.resolve({ ok: true as const, providerId: null });
    channel = 'false';
    try {
      expect(await sendNewsletterIssues(env, { fetch, email })).toBe(1);
      expect(calls).toEqual([
        'newsletter_tests_due',
        'newsletter_test_sent',
        'newsletter_channel_on'
      ]);
      calls.length = 0;
      expect(await sendNewsletterConfirmations(env, { fetch, email })).toBe(0);
      const wa = {
        ...env,
        WHATSAPP_TOKEN: 'x',
        WHATSAPP_PHONE_ID: '1',
        WHATSAPP_NEWSLETTER_ISSUE_TEMPLATE: 'rfa_newsletter_issue'
      };
      expect(await sendNewsletterIssuesWhatsApp(wa, { fetch })).toBe(0);
      expect(calls).toEqual(['newsletter_channel_on', 'newsletter_channel_on']);
    } finally {
      channel = 'true';
    }
  });
});

describe('single alerts by email (The Build TB-k3)', () => {
  const row = {
    alert: 'a1',
    subscriber: 's1',
    email: 'parent@example.org',
    language: 'en',
    unsubscribe_token: 'tok1',
    title: 'Entries close Friday',
    body: 'The Rhino Patrol challenge closes on Friday at five.',
    link: '/competitions/',
    deadline: '2026-12-31',
    monthly: false
  };

  it('writes the alert with its deadline, link, stop and leave links', () => {
    const m = subscriberAlertEmail(row, 'https://robotsforall.org.za', { en });
    expect(m.to).toBe('parent@example.org');
    expect(m.subject).toBe('Alert: Entries close Friday');
    expect(m.text).toContain('Deadline:');
    expect(m.text).toContain('https://robotsforall.org.za/competitions/');
    expect(m.text).toContain('/newsletter/#stopalerts=tok1');
    expect(m.text).toContain('/newsletter/#unsubscribe=tok1');
    expect(m.headers['List-Unsubscribe']).toContain('tok1');
  });

  it('records each send; a refusal that may pass ends the run', async () => {
    const calls: { fn: string; body: unknown }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/rpc/newsletter_channel_on')) return new Response(channel);
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) });
      if (fn === 'newsletter_alert_send_due')
        return new Response(JSON.stringify([row, { ...row, subscriber: 's2' }]));
      return new Response('');
    }) as typeof globalThis.fetch;
    const results = [
      { ok: true as const, providerId: null },
      { ok: false as const, final: false, error: 'http 503' }
    ];
    const n = await sendNewsletterAlerts(env, {
      fetch,
      email: () => Promise.resolve(results.shift() ?? { ok: true, providerId: null })
    });
    expect(n).toBe(1);
    expect(calls.filter((c) => c.fn === 'newsletter_alert_sent').map((c) => c.body)).toEqual([
      { p_alert: 'a1', p_subscriber: 's1', p_ok: true }
    ]);
  });
});

describe('newsletter issues on WhatsApp (NL-d3)', () => {
  const row = {
    issue: 'i1',
    subscriber: 's1',
    phone: '+27821234567',
    language: 'zu',
    month: '2026-12',
    title: 'Izindaba  zikaDisemba'
  };

  it('sends only the title and the archive link, in an approved language', () => {
    const body = whatsappIssueBody(row, 'rfa_newsletter_issue', ['en', 'zu'], env.SITE_URL ?? '');
    expect(body.to).toBe('27821234567');
    expect(body.template.language.code).toBe('zu');
    expect(body.template.components[0]?.parameters).toEqual([
      { type: 'text', text: 'Izindaba zikaDisemba' },
      { type: 'text', text: 'https://robotsforall.org.za/zu/newsletter/2026-12/' }
    ]);
    const en = whatsappIssueBody(row, 'rfa_newsletter_issue', ['en'], env.SITE_URL ?? '');
    expect(en.template.language.code).toBe('en');
    expect(en.template.components[0]?.parameters[1]?.text).toBe(
      'https://robotsforall.org.za/newsletter/2026-12/'
    );
  });

  it('waits for the template; records sends and refusals; leaves test-list numbers alone', async () => {
    const calls: { url: string; body: unknown }[] = [];
    let reply = () => new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }));
    const fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/rpc/newsletter_channel_on')) return new Response(channel);
      calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
      if (String(url).endsWith('newsletter_whatsapp_send_due'))
        return new Response(JSON.stringify([row]));
      if (String(url).endsWith('/messages')) return reply();
      return new Response('');
    }) as typeof globalThis.fetch;
    expect(await sendNewsletterIssuesWhatsApp(env, { fetch })).toBe(0);
    expect(calls).toEqual([]);
    const wa = { ...env, WHATSAPP_NEWSLETTER_ISSUE_TEMPLATE: 'rfa_newsletter_issue' };
    expect(await sendNewsletterIssuesWhatsApp(wa, { fetch })).toBe(1);
    expect(calls.at(-1)?.body).toEqual({ p_issue: 'i1', p_subscriber: 's1', p_ok: true });

    calls.length = 0;
    reply = () =>
      new Response(JSON.stringify({ error: { code: 131026, message: 'undeliverable' } }), {
        status: 400
      });
    await sendNewsletterIssuesWhatsApp(wa, { fetch });
    const recorded = calls.filter((c) => c.url.endsWith('newsletter_sent'));
    expect(recorded.map((c) => c.body)).toEqual([
      { p_issue: 'i1', p_subscriber: 's1', p_ok: false }
    ]);

    calls.length = 0;
    const testing = { ...wa, WHATSAPP_TEST_RECIPIENTS: '+27830000000' };
    expect(await sendNewsletterIssuesWhatsApp(testing, { fetch })).toBe(0);
    expect(calls.map((c) => c.url.split('/').pop())).toEqual(['newsletter_whatsapp_send_due']);
  });
});

describe("a foundation's monthly report (FO-33)", () => {
  const row: FoundationReportDue = {
    id: 'm1',
    email: 'admin@example.org',
    foundation: 'Ubuntu Robotics Trust',
    month: '2026-11-01'
  };

  it('names the foundation and month and links to the console, without numbers', () => {
    const m = foundationReportEmail(row, 'https://robotsforall.org.za/', en);
    expect(m.subject).toContain('Ubuntu Robotics Trust');
    expect(m.text).toContain('2026-11');
    expect(m.text).toContain('https://robotsforall.org.za/foundation/#monthly');
    expect(m.text).not.toMatch(/<|\{/);
  });

  it('makes the reports first and marks an email sent only once it went', async () => {
    const calls: { fn: string; body: unknown }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(fn === 'foundation_report_mail_due' ? JSON.stringify([row]) : '', {
        status: 200
      });
    }) as typeof globalThis.fetch;
    const now = new Date('2026-12-01T06:00:00Z');
    const failed = await sendFoundationReportMail(
      env,
      { fetch, email: () => Promise.resolve({ ok: false, error: 'down', final: false }) },
      now
    );
    expect(failed).toBe(0);
    expect(calls.map((c) => c.fn)).toEqual([
      'foundation_monthly_make',
      'foundation_report_mail_due'
    ]);
    expect(calls[0]?.body).toEqual({ p_now: now.toISOString() });
    const n = await sendFoundationReportMail(
      env,
      { fetch, email: () => Promise.resolve({ ok: true, providerId: null }) },
      now
    );
    expect(n).toBe(1);
    expect(calls.at(-1)).toEqual({ fn: 'foundation_report_mail_sent', body: { p_id: 'm1' } });
  });
});

describe('the STEM Brief to the register and invitations (FR-d)', () => {
  const calls: { fn: string; body: unknown }[] = [];
  const reply = (rows: Record<string, unknown[]>) =>
    (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/rpc/newsletter_channel_on')) return new Response(channel);
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(JSON.stringify(rows[fn] ?? ''), { status: 200 });
    }) as typeof globalThis.fetch;

  it('sends the invitation with Yes and No thanks links, then marks it mailed', async () => {
    calls.length = 0;
    const mails: { to: string; text: string; headers?: Record<string, string> }[] = [];
    const n = await sendNewsletterInvites(env, {
      fetch: reply({
        newsletter_invite_due: [
          {
            id: 'n1',
            email: 'grants@hope.example.org',
            language: 'en',
            token: 'c'.repeat(32),
            unsubscribe_token: 'u'.repeat(32),
            organisation: 'Hope Trust'
          }
        ]
      }),
      email: (m) => {
        mails.push(m);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(mails[0]?.text).toContain('Hope Trust');
    expect(mails[0]?.text).toContain(`/newsletter/#confirm=${'c'.repeat(32)}`);
    expect(mails[0]?.headers?.['List-Unsubscribe']).toContain('u'.repeat(32));
    expect(calls.at(-1)).toEqual({ fn: 'newsletter_invite_mailed', body: { p_id: 'n1' } });
  });

  it('sends the STEM Brief to register addresses and records each', async () => {
    calls.length = 0;
    const mails: { to: string; subject: string; text: string }[] = [];
    const n = await sendNewsletterRegister(env, {
      fetch: reply({
        newsletter_register_due: [
          {
            issue: 'i1',
            outside: 'x1',
            email: 'grants@hope.example.org',
            unsubscribe_token: 'u'.repeat(32),
            month: '2026-12',
            edition: { title: 'STEM Brief', blocks: [{ type: 'text', text: 'Counts.' }] }
          }
        ]
      }),
      email: (m) => {
        mails.push(m);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(mails[0]?.subject).toBe('STEM Brief');
    expect(mails[0]?.text).toContain('business address');
    expect(calls.at(-1)).toEqual({
      fn: 'newsletter_outside_sent',
      body: { p_issue: 'i1', p_outside: 'x1', p_ok: true }
    });
  });
});

describe('the short WhatsApp version and WhatsApp alerts (NL-15)', () => {
  it('adds the headlines only for a three-parameter template', async () => {
    const { whatsappIssueBody } = await import('./newsletter');
    const d = {
      issue: 'i1',
      subscriber: 's1',
      phone: '+27820000001',
      language: 'en',
      month: '2026-12',
      title: 'December news',
      headlines: 'A · B · C'
    };
    const two = whatsappIssueBody(d, 't', ['en'], 'https://robotsforall.org.za');
    const three = whatsappIssueBody(d, 't', ['en'], 'https://robotsforall.org.za', true);
    expect(two.template.components[0]?.parameters).toHaveLength(2);
    expect(three.template.components[0]?.parameters.map((p) => p.text)).toEqual([
      'December news',
      'A · B · C',
      expect.stringContaining('/newsletter/2026-12/')
    ]);
  });

  it('sends alerts only once the alert template is set, and records each', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const row = {
      alert: 'a1',
      subscriber: 's1',
      phone: '+27820000001',
      language: 'en',
      title: 'Entries close Friday',
      link: '/competitions/',
      deadline: '2026-12-30'
    };
    const fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/rpc/newsletter_channel_on')) return new Response(channel);
      calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
      if (String(url).endsWith('newsletter_alert_whatsapp_due'))
        return new Response(JSON.stringify([row]));
      if (String(url).endsWith('/messages'))
        return new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }));
      return new Response('');
    }) as typeof globalThis.fetch;
    const wa = { ...env, WHATSAPP_TOKEN: 'x', WHATSAPP_PHONE_ID: '1' };
    expect(await sendNewsletterAlertsWhatsApp(wa, { fetch })).toBe(0);
    expect(calls).toEqual([]);
    const on = { ...wa, WHATSAPP_NEWSLETTER_ALERT_TEMPLATE: 'rfa_newsletter_alert' };
    expect(await sendNewsletterAlertsWhatsApp(on, { fetch })).toBe(1);
    const sent = calls.find((c) => c.url.endsWith('/messages'))?.body as {
      template: { components: { parameters: { text: string }[] }[] };
    };
    expect(sent.template.components[0]?.parameters[1]?.text).toBe(
      'https://robotsforall.org.za/competitions/'
    );
    expect(calls.at(-1)?.body).toEqual({ p_alert: 'a1', p_subscriber: 's1', p_ok: true });
  });
});

describe('the weekly question as a voice note (VO-d2c)', () => {
  const listenEnv: Env = { ...env, WHATSAPP_QUESTION_LISTEN: 'true' };
  const voiceWorld = (note: unknown, manifest: unknown = null) => {
    const calls: { url: string; body: unknown }[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (url.endsWith('/rpc/notify_voice_note')) return Response.json(note);
      if (url === 'https://robotsforall.org.za/home-voice.json')
        return manifest ? Response.json(manifest) : new Response('', { status: 404 });
      if (url.startsWith('https://graph.facebook.com/')) return okMeta();
      return new Response('null', { status: 200 });
    }) as typeof fetch;
    return { calls, deps: { fetch: fetcher } };
  };
  const meta = (calls: { url: string; body: unknown }[]) =>
    calls.filter((c) => c.url.startsWith('https://graph.facebook.com/')).map((c) => c.body);
  const tap = () =>
    webhook(incoming({ type: 'button', button: { payload: listenPayload(MSG), text: 'Listen' } }));

  it('adds a fourth button, Listen, only once the template has it', async () => {
    const m = { ...due('whatsapp'), link: 'x', template: { name: 'q', language: 'en' } };
    const buttons = (body: unknown) =>
      (
        body as { template: { components: { type: string; parameters: { payload: string }[] }[] } }
      ).template.components
        .filter((c) => c.type === 'button')
        .map((b) => b.parameters[0]?.payload);
    expect(buttons(whatsappBody(m as never))).toHaveLength(3);
    expect(buttons(whatsappBody(m as never, true))).toEqual([
      `r:did_it:${MSG}`,
      `r:not_yet:${MSG}`,
      `r:help:${MSG}`,
      `v:${MSG}`
    ]);
    const { calls, deps } = fake([[due('whatsapp')]]);
    await sendDue(listenEnv, deps, 50, NOON);
    expect(buttons(meta(calls)[0])).toHaveLength(4);
  });

  it('reads a Listen tap', () => {
    expect(
      readWebhook(incoming({ type: 'button', button: { payload: listenPayload(MSG) } }))
    ).toEqual([{ kind: 'listen', phone: '+27821234567', messageId: MSG }]);
  });

  it('sends the reviewed recording of exactly the question’s words', async () => {
    const { calls, deps } = voiceWorld(
      { voice: true, body: 'What did the crank do?', language: 'en' },
      { languages: { en: { clips: { 'What did the crank do?': { audio: '/_astro/q1.ogg' } } } } }
    );
    expect((await handle(await tap(), listenEnv, deps)).status).toBe(200);
    expect(calls.find((c) => c.url.endsWith('/rpc/notify_voice_note'))?.body).toEqual({
      p_message: MSG,
      p_phone: '+27821234567'
    });
    expect(meta(calls)).toEqual([
      {
        messaging_product: 'whatsapp',
        to: '27821234567',
        type: 'audio',
        audio: { link: 'https://robotsforall.org.za/_astro/q1.ogg' }
      }
    ]);
  });

  it('says there is none yet for edited words or with voice off; nothing for a stranger', async () => {
    const none = { type: 'text', text: { body: en.notify_voice_none } };
    const edited = voiceWorld(
      { voice: true, body: 'What did the crank do now?', language: 'en' },
      { languages: { en: { clips: { 'What did the crank do?': { audio: '/_astro/q1.ogg' } } } } }
    );
    await handle(await tap(), listenEnv, edited.deps);
    expect(meta(edited.calls)).toEqual([expect.objectContaining(none)]);
    const off = voiceWorld({ voice: false });
    await handle(await tap(), listenEnv, off.deps);
    expect(meta(off.calls)).toEqual([expect.objectContaining(none)]);
    expect(off.calls.some((c) => c.url.endsWith('/home-voice.json'))).toBe(false);
    const stranger = voiceWorld(null);
    await handle(await tap(), listenEnv, stranger.deps);
    expect(meta(stranger.calls)).toEqual([]);
  });
});
