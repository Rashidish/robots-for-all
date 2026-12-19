// Paths for groups (migration 0313, learn your way LW-16): a club leader or family owner picks a
// path for their group; school classes keep grades; the group's learners read it.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let cls: string;
let club: string;
let token: string;
let learner: string;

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
const paths = (who: string) =>
  asLearner<{ path_id: string }>(who, `select path_id from public.my_group_paths()`).then((r) =>
    r.map((x) => x.path_id)
  );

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
  const { id: clubOrg } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('club', 'Robot Club', null, null, null, false) as id`
    )
  );
  ({ id: club } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.create_class($1, 'Saturday club', 'mixed', 'en') as id`,
      [clubOrg]
    )
  ));
  learner = await enrol('Thandi R');
});

describe('paths for groups (migration 0313)', () => {
  it('a club leader sets a path and the learners in it see it', async () => {
    const { enrol_token: clubToken } = await one(
      t.as<{ enrol_token: string }>(
        TEACHER,
        `select enrol_token from public.classes where id = $1`,
        [club]
      )
    );
    const member = (
      await one(
        t.as<{ id: string }>(
          PARENT,
          `select public.enrol_child($1, 'Lwazi K', 6, 'rocket', 'en', '1.0', 'male') as id`,
          [clubToken]
        )
      )
    ).id;
    expect(await paths(member)).toEqual([]);
    await t.as(TEACHER, `select public.set_class_path($1, 'robot-pet')`, [club]);
    expect(await paths(member)).toEqual(['robot-pet']);
    expect(await paths(learner)).toEqual([]);
    await t.as(TEACHER, `select public.set_class_path($1, null)`, [club]);
    expect(await paths(member)).toEqual([]);
  });

  it('school classes keep grades, and only the group leader can set it', async () => {
    await expect(
      t.as(TEACHER, `select public.set_class_path($1, 'robot-pet')`, [cls])
    ).rejects.toThrow(/follow grades/);
    await expect(
      t.as(OTHER_TEACHER, `select public.set_class_path($1, 'robot-pet')`, [club])
    ).rejects.toThrow(/leader/);
    await expect(
      t.as(TEACHER, `select public.set_class_path($1, 'Robot Pet!')`, [club])
    ).rejects.toThrow(/check/);
  });

  it('is nothing for an adult', async () => {
    const rows = await t.as(TEACHER, `select * from public.my_group_paths()`);
    expect(rows).toEqual([]);
  });
});
