// Resilience and security RS-b2b (migration 0395): a back-office sign-in from a country the
// person hasn't signed in from before is written to the audit log and counted, without who, as
// security.admin_new_country, which opens a critical alert. The first country sets the baseline.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
const NOBODY = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const signIn = (user: string, country: string, at?: string, mfa = true) =>
  t
    .as<{ fresh: boolean }>(
      user,
      at
        ? `select public.admin_sign_in_country($1, $2::timestamptz) as fresh`
        : `select public.admin_sign_in_country($1) as fresh`,
      at ? [country, at] : [country],
      { mfa }
    )
    .then((r) => r[0]?.fresh);
const figure = async () =>
  Number(
    (
      await t.service<{ value: string }>(
        `select value from public.telemetry_db_figures() where metric = 'security.admin_new_country'`
      )
    )[0]?.value
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [EDITOR]: 'ed@example.org',
    [NOBODY]: 'nobody@example.org'
  });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'owner'), ($2, 'content_editor')`,
    [ROOT, EDITOR]
  );
});

describe('back-office sign-ins from a new country (RS-b2b)', () => {
  it('the first country is the baseline; the same one again is nothing', async () => {
    expect(await signIn(ROOT, 'ZA')).toBe(false);
    expect(await signIn(ROOT, 'za')).toBe(false);
    expect(await figure()).toBe(0);
  });

  it('a new country later is audited with who and where, and counted without who', async () => {
    await signIn(EDITOR, 'ZA');
    expect(await signIn(EDITOR, 'NL')).toBe(true);
    expect(await figure()).toBe(1);
    const audit = await t.owner<{ user_id: string; target: string }>(
      `select user_id, target from public.audit_log where action = 'auth.new_country'`
    );
    expect(audit).toEqual([{ user_id: EDITOR, target: 'NL' }]);
    // Known from now on.
    expect(await signIn(EDITOR, 'NL')).toBe(false);
  });

  it('opens a critical alert on the next run of the database figures', async () => {
    await signIn(ROOT, 'ZA');
    await signIn(ROOT, 'T1');
    await t.service(`select public.telemetry_record_db()`);
    const open = await t.owner<{ metric: string; severity: string }>(
      `select metric, severity from public.telemetry_alerts where cleared_at is null`
    );
    expect(open).toContainEqual({ metric: 'security.admin_new_country', severity: 'critical' });
  });

  it('a country not seen for a year is forgotten and counts as new again', async () => {
    await signIn(ROOT, 'ZA', '2025-01-01T08:00:00Z');
    await signIn(ROOT, 'BW', '2025-01-02T08:00:00Z');
    await signIn(ROOT, 'ZA', '2026-01-10T08:00:00Z');
    expect(await signIn(ROOT, 'BW', '2026-01-10T09:00:00Z')).toBe(true);
  });

  it('only back-office people with MFA, only a two-letter code, and nobody reads the table', async () => {
    await expect(signIn(NOBODY, 'ZA')).rejects.toThrow(/only back-office/);
    await expect(signIn(ROOT, 'ZA', undefined, false)).rejects.toThrow(/only back-office/);
    await expect(signIn(ROOT, 'South Africa')).rejects.toThrow(/two-letter/);
    await expect(t.anon(`select public.admin_sign_in_country('ZA')`)).rejects.toThrow();
    await expect(t.as(ROOT, `select * from public.admin_sign_in_countries`)).rejects.toThrow();
  });
});
