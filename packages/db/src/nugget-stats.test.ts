// Nugget counts in impact reporting (NG-d3, migration 0537): learners who played each Nugget in
// the month while signed in, and how many got it working and reached every goal; counts only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let learners: string[] = [];

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

async function asLearner(learner: string, sql: string, params: unknown[] = []) {
  const claims = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: learner,
    sv: 1
  });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const send = (learner: string, nugget: string, goals: [boolean, boolean, boolean]) =>
  asLearner(learner, `select public.record_nugget_tries($1, 2, $2, $3, $4)`, [nugget, ...goals]);

interface Cell {
  item: string;
  kind: string;
  grade: number;
  user_type: string;
  value: string;
}
const cells = () =>
  t.owner<Cell>(
    `select item, kind, grade, user_type, value::text from public.stats_daily
      where measure = 'nugget_learners' and day = date_trunc('month', current_date)::date
      order by item, kind`
  );

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org', [PARENT]: 'parent@example.org' });
  const school = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  );
  const cls = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4A', '3-4', 'en') as id`, [
      school.id
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls.id
    ])
  );
  learners = [];
  for (const name of ['Thandi R', 'Lwazi K', 'Ayanda M']) {
    const { id } = await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, 4, 'rocket', 'en', '1.0', 'female') as id`,
        [enrol_token, name]
      )
    );
    learners.push(id);
  }
});

describe('Nugget counts (NG-d3, NG-40)', () => {
  it('counts tried, working and every goal per Nugget, and replaces the month when built again', async () => {
    const [a, b, c] = learners as [string, string, string];
    await send(a, 'drive-to-gate', [true, true, true]);
    await send(b, 'drive-to-gate', [true, false, false]);
    await send(c, 'drive-to-gate', [false, false, false]);
    await send(c, 'square-dance', [true, true, false]);
    await t.service(`select public.build_nugget_stats()`);
    const expected = [
      { item: 'drive-to-gate', kind: 'every_goal', grade: 4, user_type: 'school', value: '1' },
      { item: 'drive-to-gate', kind: 'tried', grade: 4, user_type: 'school', value: '3' },
      { item: 'drive-to-gate', kind: 'working', grade: 4, user_type: 'school', value: '2' },
      { item: 'square-dance', kind: 'tried', grade: 4, user_type: 'school', value: '1' },
      { item: 'square-dance', kind: 'working', grade: 4, user_type: 'school', value: '1' }
    ];
    expect(await cells()).toEqual(expected);
    await t.service(`select public.build_stats()`);
    expect(await cells()).toEqual(expected);
  });

  it('leaves out tries last sent in an earlier month', async () => {
    await send(learners[0] as string, 'drive-to-gate', [true, false, false]);
    await t.owner(`update public.nugget_tries set updated_at = now() - interval '2 months'`);
    await t.service(`select public.build_nugget_stats()`);
    expect(await cells()).toEqual([]);
  });

  it('is for the nightly job only', async () => {
    await expect(t.as(TEACHER, `select public.build_nugget_stats()`)).rejects.toThrow(/permission/);
  });
});
