import { describe, expect, it } from 'vitest';
import { type AlertDue, alertEmail, amount } from './alerts';
import { type Env, recordDatabaseFigures, sendTelemetryAlerts } from './handler';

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
