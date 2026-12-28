// Allowances AL-d2a (migration 0555; docs/specs/allowances.md AL-14): the usage report. Counts only:
// schools and clubs at or over each allowance, by kind, school type, province and grade. Owners only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const OTHER = '00000000-0000-4000-8000-000000000012';
let t: TestDb;
let org: string;

interface Row {
  limit: string;
  by: string;
  group: string;
  organisations: number;
  at: number;
  over: number;
}
interface Report {
  switch_on: boolean;
  rows: Row[];
}
const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const report = (who = ROOT) =>
  one(t.as<{ r: Report }>(who, `select public.allowance_usage_report() as r`)).then((x) => x.r);
const row = (r: Report, limit: string, by: string, group: string) =>
  r.rows.find((x) => x.limit === `accounts.${limit}` && x.by === by && x.group === group);
const school = async (
  admin: string,
  name: string,
  province: string,
  quintile: number,
  emis: string
) => {
  const { id } = await one(
    t.as<{ id: string }>(
      admin,
      `select public.register_organisation('school', $1, $2, $3, null) as id`,
      [name, province, emis]
    )
  );
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [id]);
  await t.owner(`update public.organisations set quintile = $2 where id = $1`, [id, quintile]);
  return id;
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, OTHER]) await t.as(u, `select public.touch_adult()`);
  org = await school(ADMIN, 'Sizwe Primary', 'Limpopo', 2, '500123456');
  await school(OTHER, 'Hill Primary', 'Gauteng', 5, '700123456');
  for (const [name, band] of [
    ['Grade 4A', '3-4'],
    ['Grade 5A', '5-6']
  ])
    await t.as(ADMIN, `select public.create_class($1, $2, $3, 'en')`, [org, name, band]);
});

describe('allowance usage report (AL-d2a)', () => {
  it('counts schools at and over each allowance by kind, school type and province', async () => {
    const r = await report();
    expect(r.switch_on).toBe(false);
    // Two grades against the default of one; one teacher against one.
    expect(row(r, 'grades_per_organisation', 'kind', 'school')).toMatchObject({
      organisations: 2,
      at: 0,
      over: 1
    });
    expect(row(r, 'teachers_per_organisation', 'kind', 'school')).toMatchObject({
      organisations: 2,
      at: 1,
      over: 0
    });
    expect(row(r, 'grades_per_organisation', 'school_type', 'no_fee')).toMatchObject({ over: 1 });
    expect(row(r, 'grades_per_organisation', 'school_type', 'fee_paying')).toMatchObject({
      organisations: 1,
      over: 0
    });
    expect(row(r, 'grades_per_organisation', 'province', 'Limpopo')).toMatchObject({ over: 1 });
    expect(row(r, 'grades_per_organisation', 'province', 'Gauteng')).toMatchObject({ over: 0 });
    expect(row(r, 'classes_per_teacher', 'kind', 'school')).toMatchObject({ over: 1 });
  });

  it('counts a school in each grade it teaches, and names no one', async () => {
    const r = await report();
    expect(row(r, 'grades_per_organisation', 'grade', '3-4')).toMatchObject({
      organisations: 1,
      over: 1
    });
    expect(row(r, 'grades_per_organisation', 'grade', '5-6')).toMatchObject({ over: 1 });
    expect(JSON.stringify(r)).not.toMatch(/Sizwe|Hill|[0-9a-f]{8}-[0-9a-f]{4}/);
  });

  it('uses the values set at the levels, the exception winning', async () => {
    await t.as(
      ROOT,
      `select public.set_allowance_value('accounts.grades_per_organisation', 'organisation', null, $1, 3, null, current_date + 30, null, 'Pilot school for the term')`,
      [org]
    );
    expect(row(await report(), 'grades_per_organisation', 'kind', 'school')).toMatchObject({
      at: 0,
      over: 0
    });
    await t.as(
      ROOT,
      `select public.set_allowance_value('accounts.grades_per_organisation', 'province', 'Limpopo', null, 2, null, null, null, 'Limpopo schools get two grades')`
    );
    // The exception is still the most specific level.
    expect(row(await report(), 'grades_per_organisation', 'kind', 'school')).toMatchObject({
      over: 0
    });
  });

  it('is for owners only', async () => {
    await expect(report(ADMIN)).rejects.toThrow(/only an owner/);
  });
});
