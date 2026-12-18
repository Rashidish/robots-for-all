// Sign-in lands on Junior (migration 0274, junior-tab spec JT-7): Grades R–2 always; a class's
// teacher or a child's parent can set it; nobody else can.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let cls: string;
let token: string;
let learner: string;
let second: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

async function asLearner<T = Record<string, unknown>>(
  who: string,
  sql: string,
  params: unknown[] = []
) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const enrol = async (name: string, grade = 5) =>
  (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, $3, 'rocket', 'en', '1.0', 'female') as id`,
        [token, name, grade]
      )
    )
  ).id;
const landing = (who: string) =>
  asLearner<{ l: string | null }>(who, `select public.my_landing() as l`).then((r) => r[0]?.l);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [TEACHER, OTHER_TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  );
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5B', '5-6', 'en') as id`, [
      org
    ])
  ));
  ({ enrol_token: token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  ));
  learner = await enrol('Thandi R');
  second = await enrol('Sipho M', 1);
});

describe('sign-in lands on Junior (migration 0274)', () => {
  it('Grades R to 2 land on Junior, others on their own page', async () => {
    expect(await landing(learner)).toBe('me');
    expect(await landing(second)).toBe('junior');
  });

  it('the class teacher sets the class; another teacher cannot', async () => {
    await expect(
      t.as(OTHER_TEACHER, `select public.set_junior_landing('class', $1, true)`, [cls])
    ).rejects.toThrow(/teacher or coach/);
    await t.as(TEACHER, `select public.set_junior_landing('class', $1, true)`, [cls]);
    expect(await landing(learner)).toBe('junior');
    await t.as(TEACHER, `select public.set_junior_landing('class', $1, false)`, [cls]);
    expect(await landing(learner)).toBe('me');
  });

  it('a parent sets it for their own child only', async () => {
    await expect(
      t.as(TEACHER, `select public.set_junior_landing('learner', $1, true)`, [learner])
    ).rejects.toThrow(/parent or guardian/);
    await t.as(PARENT, `select public.set_junior_landing('learner', $1, true)`, [learner]);
    expect(await landing(learner)).toBe('junior');
    const [row] = await t.as<{ junior_landing: boolean }>(
      PARENT,
      `select junior_landing from public.learners where id = $1`,
      [learner]
    );
    expect(row?.junior_landing).toBe(true);
  });

  it('is nothing for an adult', async () => {
    const [row] = await t.as<{ l: string | null }>(TEACHER, `select public.my_landing() as l`);
    expect(row?.l).toBeNull();
    await expect(
      t.as(TEACHER, `select public.set_junior_landing('school', $1, true)`, [cls])
    ).rejects.toThrow(/unknown switch/);
  });
});
