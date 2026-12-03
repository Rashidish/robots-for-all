// Impact reporting IR-3 (migration 0039; spec §8, §9; ADR-0020): aggregates only, raw print events
// gone after each run, and report cells with a minimum group size of 10.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ANALYST = '00000000-0000-4000-8000-000000000002';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let token: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => `${today().slice(0, 8)}01`;
const cells = (
  user: string,
  measure: string,
  splits: string[] = [],
  from = today(),
  to = today()
) =>
  t.as<{ cell: Record<string, unknown>; value: number | null; suppressed: boolean }>(
    user,
    `select cell, value::int as value, suppressed from public.stats_cells($1, $2::date, $3::date, $4)`,
    [measure, from, to, splits]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ANALYST]: 'analyst@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'reports')`, [ANALYST]);
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  );
  await t.owner(`update public.organisations set quintile = 2, area = 'rural' where id = $1`, [
    org
  ]);
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  );
  ({ enrol_token: token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  ));
});

const enrolClass = async (girls: number, boys: number) => {
  const ids: string[] = [];
  for (let i = 0; i < girls + boys; i++) {
    const { id } = await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, 4, 'robot', 'en', '1.1', $3) as id`,
        [token, `Kid ${String.fromCharCode(65 + i)}`, i < girls ? 'female' : 'male']
      )
    );
    ids.push(id);
    await t.owner(
      `insert into public.sheet_records (id, learner_id, lesson_id, sheet_code, steps_done, i_can,
         built_working, recorded_at)
       values (md5($1::text), $1::uuid, 'p1-crank-01', 'p1-crank-01-81feed', 9, array[true], true, now())`,
      [id]
    );
  }
  return ids;
};

describe('impact statistics (migration 0039)', () => {
  it('rolls prints into counts and deletes the raw events, without counting twice', async () => {
    const prints = JSON.stringify(
      Array.from({ length: 12 }, () => ({ item: 'p1-crank-01', kind: 'handbook', language: 'en' }))
    );
    await t.anon(`select public.count_prints($1::jsonb)`, [prints]);
    await t.service(`select public.build_stats()`);
    await t.service(`select public.build_stats()`);
    expect(await t.owner(`select count(*)::int as n from public.print_events`)).toEqual([{ n: 0 }]);
    await t.anon(`select public.count_prints($1::jsonb)`, [prints]);
    await t.service(`select public.build_stats()`);
    expect(await cells(ANALYST, 'prints', ['item', 'kind'])).toEqual([
      { cell: { item: 'p1-crank-01', kind: 'handbook' }, value: 24, suppressed: false }
    ]);
    // Nothing in the counts points at a person.
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'stats_daily'`
    );
    expect(cols.map((c) => c.column_name)).not.toContain('learner_id');
  });

  it('counts lessons taught with the class’s girls and boys', async () => {
    await t.anon(`select public.record_taught('p1-crank-01', 30, null, 4, 'Limpopo', 14, 12)`);
    await t.service(`select public.build_stats()`);
    await t.service(`select public.build_stats()`);
    expect(await cells(ANALYST, 'taught_learners', ['gender'])).toEqual([
      { cell: { gender: 'female' }, value: 14, suppressed: false },
      // Only one cell under 10 (4 not given), so the next smallest is hidden too.
      { cell: { gender: 'male' }, value: null, suppressed: true },
      { cell: { gender: null }, value: null, suppressed: true }
    ]);
    expect(await cells(ANALYST, 'taught_learners', ['user_type'])).toEqual([
      { cell: { user_type: 'anonymous' }, value: 30, suppressed: false }
    ]);
  });

  it('counts learners by their splits, hiding small groups', async () => {
    await enrolClass(11, 1);
    await t.service(`select public.build_stats()`);
    expect(await cells(ANALYST, 'answer_sheets_returned')).toEqual([
      { cell: {}, value: 12, suppressed: false }
    ]);
    expect(await cells(ANALYST, 'answer_sheets_returned', ['gender'])).toEqual([
      { cell: { gender: 'female' }, value: null, suppressed: true },
      { cell: { gender: 'male' }, value: null, suppressed: true }
    ]);
    expect(await cells(ANALYST, 'learners_enrolled', ['province', 'quintile'])).toEqual([
      { cell: { province: 'Limpopo', quintile: 2 }, value: 12, suppressed: false }
    ]);
    expect(await cells(ANALYST, 'learners_enrolled', ['area', 'age_band'])).toEqual([
      { cell: { area: 'rural', age_band: '10-12' }, value: 12, suppressed: false }
    ]);
    expect(await cells(ANALYST, 'learners_enrolled', ['user_type'])).toEqual([
      { cell: { user_type: 'school' }, value: 12, suppressed: false }
    ]);
    // People are counted once per month: a whole month only.
    expect(await cells(ANALYST, 'active_learners', [], monthStart(), today())).toEqual([
      { cell: {}, value: 12, suppressed: false }
    ]);
    await expect(cells(ANALYST, 'active_learners', [], '2026-01-05', '2026-01-20')).rejects.toThrow(
      /whole month/
    );
  });

  it('only the reports role and owners read it; every run is logged', async () => {
    await t.service(`select public.build_stats()`);
    await expect(cells(TEACHER, 'prints')).rejects.toThrow(/reports role/);
    await expect(t.as(ANALYST, `select * from public.stats_daily`)).rejects.toThrow(/permission/);
    await expect(t.as(ANALYST, `select * from public.stats_learner_facts`)).rejects.toThrow(
      /permission/
    );
    await expect(cells(ANALYST, 'prints', ['learner_id'])).rejects.toThrow(/not a split/);
    await expect(t.as(TEACHER, `select public.build_stats()`)).rejects.toThrow(/permission/);
    await cells(ANALYST, 'prints', ['kind']);
    expect(
      await t.owner(`select user_id, target from public.audit_log where action = 'reports.run'`)
    ).toEqual([{ user_id: ANALYST, target: 'prints' }]);
  });
});
