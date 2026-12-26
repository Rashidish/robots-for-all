// Resilience and security RS-g1 (migration 0196): figures about the platform, one set of
// watermarks, one grouped alert per figure that clears when the figure falls back, the capacity
// view and acknowledgement for owners only, readings written by the telemetry job only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
let t: TestDb;

type Alert = {
  id: number;
  metric: string;
  severity: string;
  cleared_at: string | null;
  repeats: number;
  peak: string;
  notified_at: string | null;
  acknowledged_at: string | null;
};
const alerts = () => t.owner<Alert>(`select * from public.telemetry_alerts order by id`);
const read = (metric: string, value: number) =>
  t
    .service<{ level: string }>(`select public.record_reading($1, $2) as level`, [metric, value])
    .then((r) => r[0]?.level);
const watermark = (metric: string, quota: number | null, w = 80, c = 100) =>
  t.as(ROOT, `select public.set_telemetry_watermark($1, $2, $3, $4, 'From the plan page')`, [
    metric,
    quota,
    w,
    c
  ]);

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [EDITOR]: 'ed@example.org' });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [ROOT]);
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'content_editor')`, [
    EDITOR
  ]);
});

describe('telemetry (RS-g1)', () => {
  it('no quota set: readings are kept, nothing alerts', async () => {
    expect(await read('supabase.connections', 500)).toBe('none');
    expect(await alerts()).toEqual([]);
  });

  it('warning at 80%, critical at 100%, repeats grouped, cleared when it falls back', async () => {
    await watermark('supabase.connections', 60);
    expect(await read('supabase.connections', 47)).toBe('none');
    expect(await read('supabase.connections', 48)).toBe('warning');
    expect(await read('supabase.connections', 50)).toBe('warning');
    let a = await alerts();
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ severity: 'warning', repeats: 2, cleared_at: null });

    // Sent and acknowledged as a warning; rising to critical is news again.
    await t.owner(`update public.telemetry_alerts set notified_at = now()`);
    await t.as(ROOT, `select public.acknowledge_telemetry_alert($1)`, [a[0]?.id]);
    expect(await read('supabase.connections', 61)).toBe('critical');
    a = await alerts();
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({
      severity: 'critical',
      repeats: 3,
      notified_at: null,
      acknowledged_at: null
    });
    expect(Number(a[0]?.peak)).toBe(61);

    expect(await read('supabase.connections', 10)).toBe('none');
    a = await alerts();
    expect(a[0]?.cleared_at).not.toBeNull();
    // A new crossing opens a new alert.
    expect(await read('supabase.connections', 59)).toBe('warning');
    expect(await alerts()).toHaveLength(2);
  });

  it('security signals: any value above zero is critical', async () => {
    expect(await read('security.new_admin_role', 0)).toBe('none');
    expect(await read('security.new_admin_role', 1)).toBe('critical');
    expect((await alerts())[0]).toMatchObject({
      metric: 'security.new_admin_role',
      severity: 'critical'
    });
  });

  it('the capacity view shows the latest value, level and open alert, to owners only', async () => {
    await watermark('supabase.db_size', 1000, 50, 90);
    await read('supabase.db_size', 400);
    await read('supabase.db_size', 600);
    const now = await t.as<{
      metric: string;
      value: string;
      level: string;
      alert_severity: string | null;
    }>(
      ROOT,
      `select metric, value, level, alert_severity from public.telemetry_now() where metric = 'supabase.db_size'`
    );
    expect(now).toEqual([
      { metric: 'supabase.db_size', value: '600', level: 'warning', alert_severity: 'warning' }
    ]);
    const all = await t.as(ROOT, `select * from public.telemetry_now()`);
    expect(all.length).toBeGreaterThanOrEqual(16);
    const list = await t.as<{ metric: string; repeats: number }>(
      ROOT,
      `select metric, repeats from public.telemetry_alerts_list()`
    );
    expect(list).toEqual([{ metric: 'supabase.db_size', repeats: 1 }]);
    await expect(t.as(EDITOR, `select * from public.telemetry_now()`)).rejects.toThrow(
      /only an owner/
    );
    await expect(t.as(EDITOR, `select * from public.telemetry_alerts_list()`)).rejects.toThrow(
      /only an owner/
    );
  });

  it('watermarks: owners with a reason, audited; acknowledging is audited', async () => {
    await expect(watermark('nope.nothing', 5)).rejects.toThrow(/no such figure/);
    await expect(
      t.as(
        EDITOR,
        `select public.set_telemetry_watermark('supabase.db_size', 5, 80, 100, 'Editor trying this')`
      )
    ).rejects.toThrow(/only an owner/);
    await expect(
      t.as(ROOT, `select public.set_telemetry_watermark('supabase.db_size', 5, 80, 100, 'short')`)
    ).rejects.toThrow(/reason/);
    await expect(watermark('supabase.db_size', 5, 90, 50)).rejects.toThrow();
    await watermark('security.bulk_reads', null);
    await read('security.bulk_reads', 3);
    const [a] = await alerts();
    await expect(
      t.as(EDITOR, `select public.acknowledge_telemetry_alert($1)`, [a?.id])
    ).rejects.toThrow(/only an owner/);
    await t.as(ROOT, `select public.acknowledge_telemetry_alert($1)`, [a?.id]);
    await expect(
      t.as(ROOT, `select public.acknowledge_telemetry_alert($1)`, [a?.id])
    ).rejects.toThrow(/no open alert/);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'telemetry.%' order by id`
    );
    expect(audit.map((r) => r.action)).toEqual(['telemetry.watermark', 'telemetry.acknowledge']);
  });

  it('readings come only from the telemetry job (service role), in batches of at most 100', async () => {
    await expect(
      t.as(ROOT, `select public.record_reading('supabase.connections', 5)`)
    ).rejects.toThrow(/permission denied/);
    await expect(t.anon(`select public.record_reading('supabase.connections', 5)`)).rejects.toThrow(
      /permission denied/
    );
    await expect(read('supabase.connections', -1)).rejects.toThrow(/zero or more/);
    const n = await t.service<{ n: number }>(`select public.record_readings($1::jsonb) as n`, [
      JSON.stringify([
        { metric: 'cloudflare.requests', value: 10 },
        { metric: 'services.ai_spend', value: 12.5 }
      ])
    ]);
    expect(n[0]?.n).toBe(2);
    const many = JSON.stringify(
      Array.from({ length: 101 }, () => ({ metric: 'cloudflare.requests', value: 1 }))
    );
    await expect(t.service(`select public.record_readings($1::jsonb)`, [many])).rejects.toThrow(
      /at most 100/
    );
  });

  it('the database reports its own size, connections and new back-office roles', async () => {
    const figures = await t.service<{ metric: string; value: string }>(
      `select * from public.telemetry_db_figures() order by metric`
    );
    expect(figures.map((f) => f.metric)).toEqual([
      'intake.critical',
      'intake.unrecognised',
      'intake.warning',
      'security.admin_new_country',
      'security.bulk_reads',
      'security.learner_sign_in_failures',
      'security.new_admin_role',
      'services.ai_spend',
      'services.live_learners',
      'services.live_recordings_bytes',
      'services.message_spend',
      'services.queue_length',
      'supabase.auth_events',
      'supabase.connections',
      'supabase.db_size'
    ]);
    expect(Number(figures.find((f) => f.metric === 'supabase.db_size')?.value)).toBeGreaterThan(0);
  });

  it("the services' own figures: AI spend this month in rand, with no tokens needed (RS-g2a)", async () => {
    const value = async (metric: string) =>
      Number(
        (
          await t.service<{ value: string }>(
            `select value from public.telemetry_db_figures() where metric = $1`,
            [metric]
          )
        )[0]?.value
      );
    expect(await value('services.ai_spend')).toBe(0);
    await t.owner(
      `insert into public.helper_month (month, questions, spend_cents)
       values (date_trunc('month', public.helper_today())::date, 3, 1250)
       on conflict (month) do update set spend_cents = 1250`
    );
    expect(await value('services.ai_spend')).toBe(12.5);
    expect(await value('services.queue_length')).toBe(0);
    expect(await value('services.message_spend')).toBe(0);
    // No Supabase Auth audit log in a bare Postgres: nothing, not an error.
    expect(await value('supabase.auth_events')).toBe(0);
  });

  it('keeps 90 days', async () => {
    await t.service(
      `select public.record_reading('cloudflare.requests', 1, now() - interval '91 days')`
    );
    await t.service(`select public.record_reading('cloudflare.requests', 2)`);
    await t.service(`select public.telemetry_prune()`);
    const left = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.telemetry_readings`
    );
    expect(left[0]?.n).toBe(1);
  });
});
