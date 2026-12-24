// Teacher courses TPD-5b (migration 0046): SACE endorsement per course, the SACE export rows for
// the certificate service, and the read-only SACE reviewer.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const PD = '00000000-0000-4000-8000-000000000004';
const SACE = '00000000-0000-4000-8000-000000000006';
const REVIEWER = '00000000-0000-4000-8000-000000000003';
const T1 = '00000000-0000-4000-8000-000000000101';
const T2 = '00000000-0000-4000-8000-000000000102';
let t: TestDb;
const today = () => new Date().toISOString().slice(0, 10);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [PD]: 'pd@example.org',
    [SACE]: 'sace@example.org',
    [REVIEWER]: 'reviewer@example.org',
    [T1]: 't1@example.org',
    [T2]: 't2@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const [user, role] of [
    [PD, 'pd_manager'],
    [SACE, 'sace_reviewer'],
    [REVIEWER, 'reviewer']
  ] as const) {
    await t.as(ROOT, `select public.grant_role($1, $2)`, [user, role]);
  }
});

const endorse = (user: string, status: string, points: number | null = 15) =>
  t.as(
    user,
    `select public.set_course_endorsement($1, $2, $3, $4::date, $5, $6::date, $7::date, $8)`,
    [
      'crr-foundation',
      status,
      'ACT-123',
      '2027-02-01',
      points,
      status === 'endorsed' ? '2027-04-01' : null,
      status === 'endorsed' ? '2030-03-31' : null,
      'Applied in the February window.'
    ]
  );

describe('course endorsement (migration 0046)', () => {
  it('the PD manager keeps it, audited; the SACE reviewer only reads it', async () => {
    await endorse(PD, 'applied');
    await endorse(PD, 'endorsed');
    await expect(endorse(SACE, 'lapsed')).rejects.toThrow(/PD manager/);
    await expect(endorse(REVIEWER, 'lapsed')).rejects.toThrow(/PD manager/);
    const list = await t.as<{ status: string; points: number }>(
      SACE,
      `select * from public.course_endorsement_list()`
    );
    expect(list).toMatchObject([{ status: 'endorsed', points: 15 }]);
    await expect(
      t.as(REVIEWER, `select * from public.course_endorsement_list()`)
    ).rejects.toThrow();
    const audit = await t.owner<{ before: unknown; after: { status: string } }>(
      `select before, after from public.audit_log where action = 'courses.endorsement' order by id`
    );
    expect(audit).toHaveLength(2);
    expect(audit[0]?.before).toBeNull();
    expect(audit[1]?.after.status).toBe('endorsed');
  });

  it('endorsed needs points and dates', async () => {
    await expect(
      t.as(
        PD,
        `select public.set_course_endorsement('crr-senior', 'endorsed', null, null, null, null, null, null)`
      )
    ).rejects.toThrow(/course_endorsements_endorsed/);
  });
});

describe('the SACE export rows (migration 0046)', () => {
  beforeEach(async () => {
    await t.owner(
      `insert into public.teacher_sace_numbers (user_id, sace_number, key_version)
       values ($1, decode($2, 'hex'), 1)`,
      [T1, 'ab'.repeat(40)]
    );
    await t.owner(
      `insert into public.certificate_codes (code, course_id, holder_id, issued_by_label)
       values ('RFA-AAAA-AA', 'crr-foundation', $1, 'Robots For All'),
              ('RFA-BBBB-BB', 'crr-foundation', $2, 'Robots For All')`,
      [T1, T2]
    );
  });

  it('only teachers with a saved number, still locked; audited without numbers', async () => {
    const rows = await t.as<{ holder_id: string; course_id: string; key_version: number }>(
      PD,
      `select holder_id, course_id, key_version from public.sace_export_rows($1::date, $1::date)`,
      [today()]
    );
    expect(rows).toEqual([{ holder_id: T1, course_id: 'crr-foundation', key_version: 1 }]);
    const [audit] = await t.owner<{ after: Record<string, unknown> }>(
      `select after from public.audit_log where action = 'courses.sace_export'`
    );
    expect(audit?.after['rows']).toBe(1);
    expect(JSON.stringify(audit)).not.toContain('abab');
  });

  it('the SACE reviewer and teachers cannot export; at most three months', async () => {
    await expect(
      t.as(SACE, `select * from public.sace_export_rows($1::date, $1::date)`, [today()])
    ).rejects.toThrow(/PD manager/);
    await expect(
      t.as(T1, `select * from public.sace_export_rows($1::date, $1::date)`, [today()])
    ).rejects.toThrow(/PD manager/);
    await expect(
      t.as(PD, `select * from public.sace_export_rows('2026-01-01'::date, '2026-12-31'::date)`)
    ).rejects.toThrow(/three months/);
  });

  it('SACE PD points switched off (MOD-g4r): no rows, no new numbers, removing still works', async () => {
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('teacher_courses.sace_points', 'platform', false, 'Paused for testing')`
    );
    const rows = await t.as(PD, `select * from public.sace_export_rows($1::date, $1::date)`, [
      today()
    ]);
    expect(rows).toEqual([]);
    const [audit] = await t.owner<{ after: Record<string, unknown> }>(
      `select after from public.audit_log where action = 'courses.sace_export'`
    );
    expect(audit?.after).toMatchObject({ rows: 0, switched_off: true });
    await expect(
      t.service(`select public.save_sace_number($1, decode($2, 'hex'), 1)`, [T2, 'cd'.repeat(40)])
    ).rejects.toThrow(/SACE PD points are switched off/);
    await expect(
      t.service(`select public.save_sace_number($1, decode($2, 'hex'), 1)`, [T1, 'cd'.repeat(40)])
    ).rejects.toThrow(/SACE PD points are switched off/);
    await t.as(T1, `select public.remove_sace_number()`);
    expect(
      await t.owner(`select 1 from public.teacher_sace_numbers where user_id = $1`, [T1])
    ).toEqual([]);
    await t.owner(`delete from public.module_sub_values where sub = 'teacher_courses.sace_points'`);
    await t.service(`select public.save_sace_number($1, decode($2, 'hex'), 1)`, [
      T2,
      'cd'.repeat(40)
    ]);
    const back = await t.as<{ holder_id: string }>(
      PD,
      `select holder_id from public.sace_export_rows($1::date, $1::date)`,
      [today()]
    );
    expect(back).toEqual([{ holder_id: T2 }]);
  });

  it('the SACE reviewer reads course reports, but not comments or reflections', async () => {
    const rows = await t.as<{ small: boolean; certificates: number | null }>(
      SACE,
      `select small, certificates from public.course_report($1::date, $1::date)`,
      [today()]
    );
    // Two certificates: fewer than 10 people, so hidden.
    expect(rows).toEqual([{ small: true, certificates: null }]);
    await expect(t.as(SACE, `select * from public.flagged_reflections()`)).rejects.toThrow();
    await expect(
      t.as(
        SACE,
        `select * from public.course_feedback_comments('crr-foundation', $1::date, $1::date)`,
        [today()]
      )
    ).rejects.toThrow();
  });
});
