// Allowances AL-d1 (migration 0539; docs/specs/allowances.md AL-14): the usage report, counts of
// schools and clubs at or over each allowance, by kind, quintile and province; owners only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const CLUB = '00000000-0000-4000-8000-000000000012';
const MOM = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let org: string;
let cls: string;

interface Row {
  limit_id: string;
  org_kind: string;
  quintile: number | null;
  province: string | null;
  organisations: string;
  at_allowance: string;
  over_allowance: string;
}
const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const report = () => t.as<Row>(ROOT, `select * from public.allowance_usage()`);
const row = (rows: Row[], limit: string, kind: string) => {
  const r = rows.find((x) => x.limit_id === limit && x.org_kind === kind);
  return r && [Number(r.organisations), Number(r.at_allowance), Number(r.over_allowance)];
};
let n = 0;
const addLearner = async (to: string) => {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.learners (nickname, grade, gender) values ($1, 4, 'male') returning id`,
      [`Learner ${++n}`]
    )
  );
  await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
    to,
    id
  ]);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [CLUB]: 'club@example.org',
    [MOM]: 'mom@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, CLUB, MOM]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [org]);
  await t.as(ADMIN, `select public.set_organisation_place($1, 'Limpopo', 1)`, [org]);
  ({ id: cls } = await one(
    t.as<{ id: string }>(ADMIN, `select public.create_class($1, 'Grade 4A', '3-4', 'en') as id`, [
      org
    ])
  ));
  const { id: club } = await one(
    t.as<{ id: string }>(
      CLUB,
      `select public.register_organisation('club', 'Robot Club', null, null, null, false) as id`
    )
  );
  await t.as(CLUB, `select public.create_class($1, 'Saturday club', 'mixed', 'en')`, [club]);
  await t.as(MOM, `select public.create_family_group()`);
});

describe('the allowance usage report (AL-14)', () => {
  it('counts schools and clubs at and over each allowance, by kind, quintile and province', async () => {
    for (let i = 0; i < 40; i++) await addLearner(cls);
    let rows = await report();
    expect(rows.some((r) => r.org_kind === 'family')).toBe(false);
    expect(row(rows, 'accounts.learners_per_class', 'school')).toEqual([1, 1, 0]);
    expect(row(rows, 'accounts.learners_per_class', 'club')).toEqual([1, 0, 0]);
    expect(row(rows, 'accounts.teachers_per_organisation', 'club')).toEqual([1, 1, 0]);
    expect(rows.find((r) => r.org_kind === 'school')).toMatchObject({
      quintile: 1,
      province: 'Limpopo'
    });
    // A lowered value: over, and nothing taken away (AL-9).
    await t.as(
      ROOT,
      `select public.set_module_limit('accounts.learners_per_organisation', 'platform', null, null,
         null, null, 30, 'Trying a lower allowance')`
    );
    rows = await report();
    expect(row(rows, 'accounts.learners_per_organisation', 'school')).toEqual([1, 0, 1]);
  });

  it('is for owners only', async () => {
    await expect(t.as(ADMIN, `select * from public.allowance_usage()`)).rejects.toThrow(
      /only an owner/
    );
  });
});
