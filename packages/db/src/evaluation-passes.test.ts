// Evaluation passes (access and profile AP-10, AP-b6a; migrations 0408 and 0409): owners issue a
// pass for a named person, the link's secret opens it while it is good, each opening is logged by
// day, and a revoked or ended pass opens nothing.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const OWNER = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
const ADULT = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const issue = async (days = 30, who = OWNER) =>
  (
    await t.as<{ token: string }>(
      who,
      `select public.issue_evaluation_pass('Naledi Mokoena', 'Ubuntu Trust', $1) as token`,
      [days]
    )
  )[0]?.token ?? '';
const open = (token: string, at?: string) =>
  t.anon<{ holder: string; organisation: string; expires_at: string }>(
    at
      ? `select * from public.open_evaluation_pass($1, $2::timestamptz)`
      : `select * from public.open_evaluation_pass($1)`,
    at ? [token, at] : [token]
  );
const list = () =>
  t.as<{ id: string; opens: number; days_opened: number; revoked_at: string | null }>(
    OWNER,
    `select * from public.evaluation_passes_view()`
  );

beforeEach(async () => {
  t = await TestDb.create({
    [OWNER]: 'owner@example.org',
    [EDITOR]: 'ed@example.org',
    [ADULT]: 'adult@example.org'
  });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'owner'), ($2, 'content_editor')`,
    [OWNER, EDITOR]
  );
});

describe('evaluation passes', () => {
  it('issues a pass whose secret is shown once and opens it signed out', async () => {
    const token = await issue();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const stored = await t.owner<{ token_hash: string }>(
      `select token_hash from public.evaluation_passes`
    );
    expect(stored[0]?.token_hash).not.toBe(token);
    const rows = await open(token);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.holder).toBe('Naledi Mokoena');
    expect(rows[0]?.organisation).toBe('Ubuntu Trust');
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'evaluation.%'`
    );
    expect(audit.map((a) => a.action)).toEqual(['evaluation.pass_issued']);
  });

  it('logs each opening by day', async () => {
    const token = await issue();
    await open(token);
    await open(token);
    await open(token, new Date(Date.now() + 2 * 86400_000).toISOString());
    const [row] = await list();
    expect(row?.opens).toBe(3);
    expect(row?.days_opened).toBe(2);
  });

  it('opens nothing for a wrong, revoked or ended pass', async () => {
    const token = await issue(1);
    expect(await open('f'.repeat(64))).toHaveLength(0);
    expect(await open('not a token')).toHaveLength(0);
    expect(await open(token, new Date(Date.now() + 2 * 86400_000).toISOString())).toHaveLength(0);
    const [row] = await list();
    await t.as(OWNER, `select public.revoke_evaluation_pass($1, 'done')`, [row?.id]);
    expect(await open(token)).toHaveLength(0);
    expect((await list())[0]?.revoked_at).not.toBeNull();
    await expect(
      t.as(OWNER, `select public.revoke_evaluation_pass($1)`, [row?.id])
    ).rejects.toThrow(/already revoked/);
  });

  it('lets only owners with MFA issue, list and revoke', async () => {
    await expect(issue(30, EDITOR)).rejects.toThrow(/only owners/);
    await expect(issue(30, ADULT)).rejects.toThrow(/only owners/);
    await expect(
      t.as(OWNER, `select public.issue_evaluation_pass('A B', 'Org', 30)`, [], { mfa: false })
    ).rejects.toThrow(/only owners/);
    await expect(t.as(EDITOR, `select * from public.evaluation_passes_view()`)).rejects.toThrow(
      /only owners/
    );
    await expect(issue(91)).rejects.toThrow(/1 to 90 days/);
    await expect(t.anon(`select * from public.evaluation_passes`)).rejects.toThrow();
  });

  it('deletes passes that ended over a year ago', async () => {
    await issue();
    await t.owner(
      `update public.evaluation_passes set issued_at = now() - interval '420 days',
         expires_at = now() - interval '400 days'`
    );
    expect(await list()).toHaveLength(0);
  });
});
