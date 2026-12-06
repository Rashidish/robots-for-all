// Legal switches (migration 0091; CLAUDE.md §7): off until the owner records the lawyer's
// sign-off; switching on needs it; withdrawing it switches off; every change audited.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SOMEONE = '00000000-0000-4000-8000-000000000013';
let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [SOMEONE]: 'someone@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
});

const on = async (key: string) =>
  (await t.anon<{ on: boolean }>(`select public.legal_switch_on($1) as on`, [key]))[0]?.on;

describe('legal switches', () => {
  it('start off, open only after the lawyer’s sign-off, and close when it is withdrawn', async () => {
    expect(await on('named_records')).toBe(false);
    expect(await on('no_such_switch')).toBe(false);
    await expect(t.as(SOMEONE, `select * from public.legal_switches_view()`)).rejects.toThrow(
      /owner/
    );
    await expect(
      t.as(SOMEONE, `select public.set_legal_switch('named_records', true)`)
    ).rejects.toThrow(/owner/);
    await expect(
      t.as(ROOT, `select public.set_legal_switch('named_records', true)`)
    ).rejects.toThrow(/sign-off first/);
    await expect(
      t.as(ROOT, `select public.record_legal_signoff('named_records', 'ok')`)
    ).rejects.toThrow(/at least 10/);
    await t.as(
      ROOT,
      `select public.record_legal_signoff('named_records', 'Signed 2027-01-10 by counsel')`
    );
    await t.as(ROOT, `select public.set_legal_switch('named_records', true)`);
    expect(await on('named_records')).toBe(true);
    expect(
      await t.as(ROOT, `select key, is_on, lawyer_note from public.legal_switches_view()`)
    ).toContainEqual({
      key: 'named_records',
      is_on: true,
      lawyer_note: 'Signed 2027-01-10 by counsel'
    });
    // Off always works; withdrawing the sign-off also switches off.
    await t.as(ROOT, `select public.set_legal_switch('named_records', false)`);
    await t.as(ROOT, `select public.set_legal_switch('named_records', false)`);
    await t.as(ROOT, `select public.set_legal_switch('named_records', true)`);
    await t.as(ROOT, `select public.record_legal_signoff('named_records', null)`);
    expect(await on('named_records')).toBe(false);
    await expect(t.as(ROOT, `select public.set_legal_switch('nope_nope', false)`)).rejects.toThrow(
      /no such switch/
    );
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'legal.%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'legal.signoff',
      'legal.switch',
      'legal.switch',
      'legal.switch',
      'legal.switch',
      'legal.signoff'
    ]);
  });
});
