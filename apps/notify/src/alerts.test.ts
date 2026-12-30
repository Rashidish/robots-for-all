import { describe, expect, it } from 'vitest';
import {
  type AlertDue,
  adminCodeBody,
  alertEmail,
  alertLine,
  amount,
  type TextDue
} from './alerts';
import { type Env, recordDatabaseFigures, sendAlertTexts, sendTelemetryAlerts } from './handler';
import { GRAPH } from './whatsapp';

const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_KEY: 'k' } as Env;
const row: AlertDue = {
  alert_id: 7,
  kind: 'opened',
  metric: 'supabase.connections',
  about: 'Database connections now',
  unit: 'count',
  quota: '100',
  severity: 'warning',
  value: '85',
  peak: '88',
  opened_at: '2026-12-14T08:00:00Z',
  cleared_at: null,
  emails: ['a@example.org', 'b@example.org']
};

describe('alert emails', () => {
  it('say which figure and how much, with a link that needs signing in', () => {
    const m = alertEmail(row, 'https://admin.robotsforall.org.za');
    expect(m.subject).toBe('Warning: Database connections now: 85 of 100 (85%)');
    expect(m.text).toContain('10:00');
    expect(m.text).toContain('https://admin.robotsforall.org.za/capacity/');
    expect(m.text).toContain('sign-in needed');
    expect(m.text).not.toMatch(/@|token|key=/);
  });

  it('word critical, escalated and cleared alerts plainly', () => {
    expect(alertEmail({ ...row, severity: 'critical' }, 'x').text).toContain('30 minutes');
    const esc = alertEmail({ ...row, severity: 'critical', kind: 'escalated' }, 'x');
    expect(esc.subject).toMatch(/^Not yet acknowledged: Critical:/);
    const cl = alertEmail({ ...row, kind: 'cleared', cleared_at: '2026-12-14T09:30:00Z' }, 'x');
    expect(cl.subject).toBe('Cleared: Database connections now');
    expect(cl.text).toContain('11:30');
  });

  it('shows units', () => {
    expect(amount('bytes', 3 * 1024 * 1024)).toBe('3.0 MB');
    expect(amount('rand', '12.5')).toBe('R12.50');
    expect(amount('ms', 40)).toBe('40 ms');
    expect(amount('count', null)).toBe('—');
    expect(alertEmail({ ...row, quota: null }, 'x').subject).toBe(
      'Warning: Database connections now: 85'
    );
  });
});

describe('sending alerts', () => {
  const fake = (rows: AlertDue[]) => {
    const calls: { fn: string; body: unknown }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      const fn = String(url).split('/rpc/')[1] ?? '';
      calls.push({ fn, body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(fn === 'telemetry_alerts_due' ? JSON.stringify(rows) : '', {
        status: 200
      });
    }) as typeof globalThis.fetch;
    return { calls, fetch };
  };

  it('records the heartbeat, sends to each owner and marks the alert sent', async () => {
    const { calls, fetch } = fake([row]);
    const to: string[] = [];
    const n = await sendTelemetryAlerts(env, {
      fetch,
      email: (m) => {
        to.push(m.to);
        return Promise.resolve({ ok: true, providerId: null });
      }
    });
    expect(n).toBe(1);
    expect(to).toEqual(['a@example.org', 'b@example.org']);
    expect(calls.map((c) => c.fn)).toEqual([
      'telemetry_heartbeat',
      'telemetry_alerts_due',
      'telemetry_alert_sent'
    ]);
    expect(calls[0]?.body).toEqual({ p_job: 'alerts' });
    expect(calls[2]?.body).toEqual({ p_alert: 7, p_kind: 'opened' });
  });

  it('keeps an alert queued when any email fails, or nobody is left to tell', async () => {
    const { calls, fetch } = fake([row, { ...row, alert_id: 8, emails: [] }]);
    let i = 0;
    const n = await sendTelemetryAlerts(env, {
      fetch,
      email: () =>
        Promise.resolve(
          i++ === 0 ? { ok: true, providerId: null } : { ok: false, error: 'down', final: false }
        )
    });
    expect(n).toBe(0);
    expect(calls.map((c) => c.fn)).not.toContain('telemetry_alert_sent');
  });

  it('waits while email isn’t set up', async () => {
    const { calls, fetch } = fake([row]);
    expect(await sendTelemetryAlerts(env, { fetch })).toBe(0);
    expect(calls.map((c) => c.fn)).not.toContain('telemetry_alert_sent');
  });

  it('records the database figures through the service rpc (RS-b2a)', async () => {
    const { calls, fetch } = fake([]);
    await recordDatabaseFigures(env, { fetch });
    expect(calls.map((c) => c.fn)).toEqual(['telemetry_record_db']);
  });
});

describe('critical alerts on WhatsApp (RS-g3b1)', () => {
  const text: TextDue = {
    alert_id: 9,
    kind: 'opened',
    about: 'Database connections now',
    unit: 'count',
    quota: '100',
    value: '120',
    phones: ['+27821234567', '+27831234567']
  };
  const wa = {
    ...env,
    WHATSAPP_TOKEN: 't',
    WHATSAPP_PHONE_ID: '1',
    WHATSAPP_ADMIN_ALERT_TEMPLATE: 'admin_alert',
    WHATSAPP_ADMIN_CODE_TEMPLATE: 'admin_code'
  } as Env;
  const fake = (texts: TextDue[], codes: unknown[] = [], status = 200) => {
    const rpcs: { fn: string; body: unknown }[] = [];
    const posts: { to: string; template: { name: string } }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (String(url).startsWith(`${GRAPH}/`)) {
        posts.push(body);
        return new Response(JSON.stringify({ messages: [{ id: 'w' }] }), { status });
      }
      const fn = String(url).split('/rpc/')[1] ?? '';
      rpcs.push({ fn, body });
      const out =
        fn === 'telemetry_alert_texts_due'
          ? texts
          : fn === 'telemetry_alert_phone_codes_due'
            ? codes
            : '';
      return new Response(out === '' ? '' : JSON.stringify(out), { status: 200 });
    }) as typeof globalThis.fetch;
    return { rpcs, posts, fetch };
  };

  it('says the figure and how much, nothing else', () => {
    expect(alertLine(text)).toBe('Database connections now: 120 of 100 (120%)');
    expect(alertLine({ ...text, kind: 'escalated', quota: null })).toBe(
      'Not yet acknowledged: Database connections now: 120'
    );
    const b = adminCodeBody('+27821234567', '123456', 'admin_code');
    expect(b.to).toBe('27821234567');
    expect(JSON.stringify(b)).toContain('123456');
  });

  it('sends the codes, then texts each phone and marks the alert', async () => {
    const { rpcs, posts, fetch } = fake(
      [text],
      [{ user_id: 'u', phone: '+27821234567', code: '123456' }]
    );
    expect(await sendAlertTexts(wa, { fetch })).toBe(1);
    expect(posts.map((p) => [p.to, p.template.name])).toEqual([
      ['27821234567', 'admin_code'],
      ['27821234567', 'admin_alert'],
      ['27831234567', 'admin_alert']
    ]);
    expect(rpcs.map((r) => r.fn)).toEqual([
      'telemetry_alert_phone_codes_due',
      'telemetry_alert_phone_code_sent',
      'telemetry_alert_texts_due',
      'telemetry_alert_texted'
    ]);
    expect(rpcs[3]?.body).toEqual({ p_alert: 9, p_kind: 'opened' });
  });

  it('leaves a text for the next run while the provider is busy', async () => {
    const { rpcs, fetch } = fake([text], [], 503);
    expect(await sendAlertTexts(wa, { fetch })).toBe(0);
    expect(rpcs.map((r) => r.fn)).not.toContain('telemetry_alert_texted');
  });

  it('sends nothing until the keys and templates are set', async () => {
    const { rpcs, posts, fetch } = fake([text]);
    expect(await sendAlertTexts(env, { fetch })).toBe(0);
    expect(
      await sendAlertTexts(
        { ...wa, WHATSAPP_ADMIN_ALERT_TEMPLATE: '', WHATSAPP_ADMIN_CODE_TEMPLATE: '' } as Env,
        {
          fetch
        }
      )
    ).toBe(0);
    expect(rpcs).toHaveLength(0);
    expect(posts).toHaveLength(0);
  });
});

describe('critical alerts by SMS (RS-g3b2, BulkSMS)', () => {
  const text: TextDue = {
    alert_id: 9,
    kind: 'opened',
    about: 'Database connections now',
    unit: 'count',
    quota: '100',
    value: '120',
    phones: ['+27821234567'],
    sms_phones: ['+27831234567']
  };
  const both = {
    ...env,
    WHATSAPP_TOKEN: 't',
    WHATSAPP_PHONE_ID: '1',
    WHATSAPP_ADMIN_ALERT_TEMPLATE: 'admin_alert',
    WHATSAPP_ADMIN_CODE_TEMPLATE: 'admin_code',
    SMS_PROVIDER: 'bulksms',
    BULKSMS_TOKEN_ID: 'id',
    BULKSMS_TOKEN_SECRET: 'secret'
  } as Env;
  const fake = (texts: TextDue[], codes: unknown[] = [], smsStatus = 201) => {
    const rpcs: string[] = [];
    const wa: string[] = [];
    const sms: { to: string; body: string; auth: string }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (String(url) === 'https://api.bulksms.com/v1/messages') {
        const auth = new Headers(init?.headers).get('authorization') ?? '';
        sms.push({ to: body.to, body: body.body, auth });
        return new Response(JSON.stringify([{ id: 's' }]), { status: smsStatus });
      }
      if (String(url).startsWith(`${GRAPH}/`)) {
        wa.push(body.to);
        return new Response(JSON.stringify({ messages: [{ id: 'w' }] }), { status: 200 });
      }
      const fn = String(url).split('/rpc/')[1] ?? '';
      rpcs.push(fn);
      const out =
        fn === 'telemetry_alert_texts_due'
          ? texts
          : fn === 'telemetry_alert_phone_codes_due'
            ? codes
            : '';
      return new Response(out === '' ? '' : JSON.stringify(out), { status: 200 });
    }) as typeof globalThis.fetch;
    return { rpcs, wa, sms, fetch };
  };

  it('sends each phone’s code and alert by its own channel', async () => {
    const { rpcs, wa, sms, fetch } = fake(
      [text],
      [{ user_id: 'u', phone: '+27831234567', code: '654321', by_sms: true }]
    );
    expect(await sendAlertTexts(both, { fetch })).toBe(1);
    expect(wa).toEqual(['27821234567']);
    expect(sms.map((m) => m.to)).toEqual(['+27831234567', '+27831234567']);
    expect(sms[0]?.body).toContain('654321');
    expect(sms[1]?.body).toBe(
      'Robots For All critical alert: Database connections now: 120 of 100 (120%). Acknowledge it in the back office.'
    );
    expect(sms[0]?.auth).toBe(`Basic ${btoa('id:secret')}`);
    expect(rpcs).toEqual([
      'telemetry_alert_phone_codes_due',
      'telemetry_alert_phone_code_sent',
      'telemetry_alert_texts_due',
      'telemetry_alert_texted'
    ]);
  });

  it('SMS alone works without WhatsApp; busy keeps the alert for the next run', async () => {
    const smsOnly = {
      ...env,
      ...{ SMS_PROVIDER: 'bulksms', BULKSMS_TOKEN_ID: 'i', BULKSMS_TOKEN_SECRET: 's' }
    } as Env;
    const ok = fake([text]);
    expect(await sendAlertTexts(smsOnly, { fetch: ok.fetch })).toBe(1);
    expect(ok.wa).toEqual([]);
    const busy = fake([text], [], 503);
    expect(await sendAlertTexts(smsOnly, { fetch: busy.fetch })).toBe(0);
    expect(busy.rpcs).not.toContain('telemetry_alert_texted');
  });

  it('a code for an SMS phone waits while SMS isn’t set up', async () => {
    const waOnly = { ...both, SMS_PROVIDER: undefined } as Env;
    const { rpcs, sms, fetch } = fake(
      [],
      [{ user_id: 'u', phone: '+27831234567', code: '1', by_sms: true }]
    );
    await sendAlertTexts(waOnly, { fetch });
    expect(sms).toEqual([]);
    expect(rpcs).not.toContain('telemetry_alert_phone_code_sent');
  });
});
