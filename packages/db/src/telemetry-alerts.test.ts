// Resilience and security RS-g3a (migration 0197): which telemetry alerts are sent, to whom and
// when: once on opening (warnings wait out quiet hours), to the second contacts if a critical one
// isn't acknowledged in 30 minutes, once on clearing; owners only; heartbeats.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SECOND = '00000000-0000-4000-8000-000000000002';
const EDITOR = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

// 10:00 and 23:00 in South Africa (UTC+2).
const DAY = '2026-12-14T08:00:00Z';
const NIGHT = '2026-12-14T21:00:00Z';
const plus = (iso: string, minutes: number) =>
  new Date(Date.parse(iso) + minutes * 60000).toISOString();

type Due = { alert_id: number; kind: string; metric: string; severity: string; emails: string[] };
const due = (at: string) =>
  t.service<Due>(`select * from public.telemetry_alerts_due($1::timestamptz)`, [at]);
const sent = (id: number, kind: string, at: string) =>
  t.service(`select public.telemetry_alert_sent($1, $2, $3::timestamptz)`, [id, kind, at]);
const read = (metric: string, value: number, at: string) =>
  t.service(`select public.record_reading($1, $2, $3::timestamptz)`, [metric, value, at]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [SECOND]: 'second@example.org',
    [EDITOR]: 'ed@example.org'
  });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'owner'), ($2, 'owner'),
    ($3, 'content_editor')`,
    [ROOT, SECOND, EDITOR]
  );
  await t.as(
    ROOT,
    `select public.set_telemetry_watermark('supabase.connections', 100, 80, 100, 'From the plan page')`
  );
});

describe('sending alerts', () => {
  it('sends a new warning once, by day, to every owner and never to other admins', async () => {
    await read('supabase.connections', 85, DAY);
    const d = await due(DAY);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ kind: 'opened', severity: 'warning' });
    expect(d[0]?.emails).toEqual(['root@example.org', 'second@example.org']);
    await sent(d[0]?.alert_id ?? 0, 'opened', DAY);
    expect(await due(plus(DAY, 1))).toHaveLength(0);
  });

  it('holds a warning through quiet hours but never a critical alert', async () => {
    await read('supabase.connections', 85, NIGHT);
    expect(await due(NIGHT)).toHaveLength(0);
    // 06:00 in South Africa: sent.
    expect(await due('2026-12-15T04:00:00Z')).toHaveLength(1);
    await read('supabase.connections', 120, NIGHT);
    const d = await due(NIGHT);
    expect(d.map((x) => [x.kind, x.severity])).toEqual([['opened', 'critical']]);
  });

  it('escalates a critical alert not acknowledged in 30 minutes, to the second contacts', async () => {
    await t.as(ROOT, `select public.set_telemetry_alert_contact($1, 1::smallint)`, [ROOT]);
    await t.as(ROOT, `select public.set_telemetry_alert_contact($1, 2::smallint)`, [SECOND]);
    await read('supabase.connections', 120, DAY);
    const [first] = await due(DAY);
    expect(first?.emails).toEqual(['root@example.org']);
    await sent(first?.alert_id ?? 0, 'opened', DAY);
    expect(await due(plus(DAY, 29))).toHaveLength(0);
    const [esc] = await due(plus(DAY, 31));
    expect(esc).toMatchObject({ kind: 'escalated' });
    expect(esc?.emails).toEqual(['second@example.org']);
    await sent(esc?.alert_id ?? 0, 'escalated', plus(DAY, 31));
    expect(await due(plus(DAY, 90))).toHaveLength(0);
  });

  it('does not escalate an acknowledged alert', async () => {
    await read('supabase.connections', 120, DAY);
    const [first] = await due(DAY);
    await sent(first?.alert_id ?? 0, 'opened', DAY);
    await t.as(ROOT, `select public.acknowledge_telemetry_alert($1)`, [first?.alert_id]);
    expect(await due(plus(DAY, 45))).toHaveLength(0);
  });

  it('tells people once when an alert they heard about clears; one never sent stays quiet', async () => {
    await read('supabase.connections', 85, DAY);
    const [first] = await due(DAY);
    await sent(first?.alert_id ?? 0, 'opened', DAY);
    await read('supabase.connections', 10, plus(DAY, 10));
    const [cleared] = await due(plus(DAY, 10));
    expect(cleared).toMatchObject({ kind: 'cleared' });
    await sent(cleared?.alert_id ?? 0, 'cleared', plus(DAY, 10));
    expect(await due(plus(DAY, 11))).toHaveLength(0);
    // A warning in quiet hours that clears before morning is never sent.
    await read('supabase.connections', 85, NIGHT);
    await read('supabase.connections', 10, plus(NIGHT, 30));
    expect(await due('2026-12-15T05:00:00Z')).toHaveLength(0);
  });

  it('is for the service only', async () => {
    await expect(t.as(ROOT, `select * from public.telemetry_alerts_due()`)).rejects.toThrow();
    await expect(t.as(ROOT, `select public.telemetry_alert_sent(1, 'opened')`)).rejects.toThrow();
    await expect(t.as(ROOT, `select public.telemetry_heartbeat('alerts')`)).rejects.toThrow();
    await expect(t.anon(`select * from public.telemetry_alerts_due()`)).rejects.toThrow();
  });
});

describe('contacts and heartbeats', () => {
  it('lets owners set contacts (audited), owners only, and lists them', async () => {
    await t.as(ROOT, `select public.set_telemetry_alert_contact($1, 2::smallint)`, [SECOND]);
    const list = await t.as<{ email: string; rank: number | null }>(
      ROOT,
      `select email, rank from public.telemetry_alert_contacts_list()`
    );
    expect(list).toEqual([
      { email: 'second@example.org', rank: 2 },
      { email: 'root@example.org', rank: null }
    ]);
    await expect(
      t.as(ROOT, `select public.set_telemetry_alert_contact($1, 1::smallint)`, [EDITOR])
    ).rejects.toThrow(/owners only/);
    await expect(
      t.as(EDITOR, `select public.set_telemetry_alert_contact($1, 1::smallint)`, [EDITOR])
    ).rejects.toThrow();
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'telemetry.contact'`
    );
    expect(audit).toHaveLength(1);
    await t.as(ROOT, `select public.set_telemetry_alert_contact($1, null)`, [SECOND]);
    const after = await t.owner(`select * from public.telemetry_alert_contacts`);
    expect(after).toHaveLength(0);
  });

  it('records when each job last ran, for owners to see', async () => {
    await t.service(`select public.telemetry_heartbeat('alerts', $1::timestamptz)`, [DAY]);
    await t.service(`select public.telemetry_heartbeat('alerts', $1::timestamptz)`, [plus(DAY, 5)]);
    const hb = await t.as<{ job: string; at: string }>(
      ROOT,
      `select job, at from public.telemetry_heartbeats_list()`
    );
    expect(hb).toHaveLength(1);
    expect(new Date(hb[0]?.at ?? '').toISOString()).toBe(plus(DAY, 5));
    await expect(
      t.as(EDITOR, `select * from public.telemetry_heartbeats_list()`)
    ).rejects.toThrow();
    // Any job may report (migration 0527), but only with a job's name.
    await t.service(`select public.telemetry_heartbeat('funders_read')`);
    await expect(t.service(`select public.telemetry_heartbeat('Not a job!')`)).rejects.toThrow();
  });
});

describe('the database security signals (RS-b2a, migration 0198)', () => {
  const bulk = (user: string, n: number) =>
    t.owner(
      `insert into public.audit_log (user_id, action, target)
       select $1::uuid, 'competitions.export', 'c' || g from generate_series(1, $2::int) g`,
      [user, n]
    );
  const figure = async (metric: string) =>
    Number(
      (
        await t.service<{ value: string }>(
          `select value from public.telemetry_db_figures() where metric = $1`,
          [metric]
        )
      )[0]?.value
    );

  it('counts people with more than 10 exports in an hour, never a normal day', async () => {
    await bulk(SECOND, 10);
    expect(await figure('security.bulk_reads')).toBe(0);
    await bulk(EDITOR, 11);
    expect(await figure('security.bulk_reads')).toBe(1);
  });

  it('records the figures with the database heartbeat, and a signal opens a critical alert', async () => {
    await bulk(EDITOR, 12);
    const n = await t.service<{ n: number }>(`select public.telemetry_record_db() as n`);
    // 15 with recording storage (services.live_recording_bytes, migration 0513).
    expect(n[0]?.n).toBe(15);
    const open = await t.owner<{ metric: string; severity: string }>(
      `select metric, severity from public.telemetry_alerts where cleared_at is null`
    );
    expect(open).toContainEqual({ metric: 'security.bulk_reads', severity: 'critical' });
    const beats = await t.as<{ job: string }>(
      ROOT,
      `select job from public.telemetry_heartbeats_list()`
    );
    expect(beats.map((b) => b.job)).toContain('database');
  });

  it('is the service role only', async () => {
    await expect(t.as(ROOT, `select public.telemetry_record_db()`)).rejects.toThrow();
    await expect(t.anon(`select public.telemetry_record_db()`)).rejects.toThrow();
  });
});

describe('alert emails from Cloudflare (RS-g4a, migration 0199)', () => {
  const intake = (kind: string, subject: string, at = DAY) =>
    t.service<{ level: string }>(
      `select public.intake_alert($1, 'notify.cloudflare.com', $2, $3::timestamptz) as level`,
      [kind, subject, at]
    );

  it('a critical email opens a critical alert that reaches the owners', async () => {
    expect((await intake('critical', 'DDoS attack detected'))[0]?.level).toBe('critical');
    const d = await due(DAY);
    expect(d.map((x) => [x.metric, x.severity])).toEqual([['intake.critical', 'critical']]);
  });

  it('a warning email is a warning, ten in an hour are critical', async () => {
    expect((await intake('warning', 'Usage at 80%'))[0]?.level).toBe('warning');
    for (let i = 1; i < 9; i++) await intake('warning', 'Usage at 80%', plus(DAY, i));
    expect((await intake('warning', 'Usage at 80%', plus(DAY, 9)))[0]?.level).toBe('critical');
  });

  it('keeps an unreadable email as unrecognised, with control characters taken out', async () => {
    expect((await intake('unrecognised', 'Odd\u0007 subject\n'))[0]?.level).toBe('warning');
    const rows = await t.as<{ subject: string; kind: string }>(
      ROOT,
      `select subject, kind from public.alert_intake_list(90)`
    );
    expect(rows).toEqual([{ subject: 'Odd subject', kind: 'unrecognised' }]);
  });

  it('is the service role only to record, owners only to read', async () => {
    await expect(
      t.as(ROOT, `select public.intake_alert('critical', 'x.com', 'y')`)
    ).rejects.toThrow();
    await expect(t.anon(`select public.intake_alert('critical', 'x.com', 'y')`)).rejects.toThrow();
    await expect(t.as(EDITOR, `select * from public.alert_intake_list(90)`)).rejects.toThrow();
    await expect(intake('other', 'y')).rejects.toThrow('no such kind');
  });
});
