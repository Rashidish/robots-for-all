// Formal enrolment, part a (assessment spec §5.11, ASM-3a, migration 0078): the principal of a
// verified school accepts the compliance statement, chooses admission numbers, and can withdraw;
// every change is in the opt-in record with a Staff ID; a new statement version needs accepting
// again; opt-ins B and C stay off until the district agrees (ASM-3b).
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const PRINCIPAL = '00000000-0000-4000-8000-000000000012';
const TEACHER = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000014';
const VERIFIER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let school: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const status = (who: string) =>
  one(
    t.as<{
      active: boolean;
      formal: boolean;
      needs_acceptance: boolean;
      admission_numbers: boolean;
      ai_moderation: boolean;
      accepted_by_code: string | null;
      i_am_principal: boolean;
    }>(who, `select * from public.formal_status($1)`, [school])
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [PRINCIPAL]: 'principal@example.org',
    [TEACHER]: 'teacher@example.org',
    [STRANGER]: 'stranger@example.org',
    [VERIFIER]: 'verifier@example.org'
  });
  for (const u of [ADMIN, PRINCIPAL, TEACHER, STRANGER])
    await t.as(u, `select public.touch_adult()`);
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  ({ id: school } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456',
         null) as id`
    )
  ));
  await t.as(ADMIN, `select public.add_staff($1, $2, 'principal')`, [school, PRINCIPAL]);
  await t.as(ADMIN, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
});

describe('formal enrolment (§5.11, ASM-3a)', () => {
  it('the statement version matches docs/school-compliance-statement.md', async () => {
    const doc = readFileSync(
      new URL('../../../docs/school-compliance-statement.md', import.meta.url),
      'utf8'
    );
    const version = /\*\*Version:\*\* ([0-9.]+)/.exec(doc)?.[1];
    const { v } = await one(t.anon<{ v: string }>(`select public.formal_statement_version() as v`));
    expect(v).toBe(version);
  });

  it('needs a verified school, its principal and the current statement', async () => {
    await expect(
      t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school])
    ).rejects.toThrow(/verified school/);
    await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [school]);
    for (const who of [ADMIN, TEACHER, STRANGER])
      await expect(
        t.as(who, `select public.accept_formal($1, '0.3', false)`, [school])
      ).rejects.toThrow(/principal/);
    await expect(
      t.as(PRINCIPAL, `select public.accept_formal($1, '0.2', false)`, [school])
    ).rejects.toThrow(/current statement/);
    expect((await status(TEACHER)).active).toBe(false);
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', true)`, [school]);
    const s = await status(TEACHER);
    expect(s).toMatchObject({
      active: true,
      formal: true,
      needs_acceptance: false,
      admission_numbers: true,
      ai_moderation: false,
      i_am_principal: false
    });
    expect(s.accepted_by_code).toMatch(/^RFS-/);
    expect((await status(PRINCIPAL)).i_am_principal).toBe(true);
    await expect(
      t.as(STRANGER, `select * from public.formal_status($1)`, [school])
    ).rejects.toThrow(/staff/);
  });

  it('keeps every change with a Staff ID; withdrawing turns everything off', async () => {
    await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [school]);
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    await t.as(PRINCIPAL, `select public.set_admission_numbers($1, true)`, [school]);
    await expect(
      t.as(TEACHER, `select public.set_admission_numbers($1, false)`, [school])
    ).rejects.toThrow(/principal/);
    await t.as(PRINCIPAL, `select public.withdraw_formal($1)`, [school]);
    expect(await status(TEACHER)).toMatchObject({
      active: false,
      formal: false,
      admission_numbers: false
    });
    const log = await t.as<{ change: string; staff_code: string; choices: { formal: boolean } }>(
      TEACHER,
      `select * from public.formal_log($1)`,
      [school]
    );
    expect(log.map((l) => l.change)).toEqual(['withdrawn', 'admission_numbers', 'accepted']);
    expect(log.every((l) => /^RFS-/.test(l.staff_code))).toBe(true);
    expect(log[0]?.choices.formal).toBe(false);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'assessment.formal_%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'assessment.formal_accepted',
      'assessment.formal_admission_numbers',
      'assessment.formal_withdrawn'
    ]);
    // After withdrawing, accepting again turns it back on.
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    expect((await status(TEACHER)).active).toBe(true);
  });

  it('an older statement version or an earlier year needs accepting again', async () => {
    await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [school]);
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    await t.owner(
      `update public.formal_enrolments set statement_version = '0.2' where organisation_id = $1`,
      [school]
    );
    expect(await status(TEACHER)).toMatchObject({ active: false, needs_acceptance: true });
    await t.owner(
      `update public.formal_enrolments set statement_version = '0.3', confirmed_year = 2020
        where organisation_id = $1`,
      [school]
    );
    expect(await status(TEACHER)).toMatchObject({ active: false, needs_acceptance: true });
  });

  it('opt-ins B and C cannot be on without the district (enforced by the table)', async () => {
    await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [school]);
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    await expect(
      t.owner(
        `update public.formal_enrolments set ai_moderation = true where organisation_id = $1`,
        [school]
      )
    ).rejects.toThrow(/check/);
    await expect(t.as(PRINCIPAL, `select * from public.formal_enrolments`)).rejects.toThrow(
      /permission denied/
    );
  });
});

describe('formal assessment as a module (migration 0182, modules MOD-14, MOD-15)', () => {
  it('off for a school: not active and no enrolling, but still enrolled; back on, active again', async () => {
    await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [school]);
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    expect((await status(TEACHER)).active).toBe(true);
    await t.as(ROOT, `select public.grant_role($1, 'owner')`, [ROOT]).catch(() => undefined);
    const set = (state: string) =>
      t.as(ROOT, `select public.set_module_org_setting($1, 'formal_assessment', $2, $3)`, [
        school,
        state,
        'Not in this school’s package'
      ]);
    await set('off');
    const s = await status(TEACHER);
    expect(s).toMatchObject({ active: false, formal: true, needs_acceptance: false });
    await expect(
      t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school])
    ).rejects.toThrow(/not switched on/);
    await set('default');
    expect((await status(TEACHER)).active).toBe(true);
  });
});
