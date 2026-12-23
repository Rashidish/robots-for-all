// Sign-in without a card, part 1 (access and profile AP-12, AP-c1; migration 0397): robot names
// from Grade 3, who may read them, and the sign-in service's lookup by robot name.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000022';
let t: TestDb;
let learner: string;
let enrol = '';

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

/** As a learner session, the way the sign-in service's token will look. */
async function asLearner<T = Record<string, unknown>>(id: string, sv: number, sql: string) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: id, sv });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  for (const u of [TEACHER, PARENT, STRANGER]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  );
  const c = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );

  enrol = c.enrol_token;
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 4, 'rocket', 'en', '1.0', 'female') as id`,
      [c.enrol_token]
    )
  ));
});

/** As the database owner, for set-up and looking inside. */
const su = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await t.db.query<T>(sql, params)).rows;
const NAME = /^[A-Z][a-z]{2,11}-[0-9]{4}$/;
const robotOf = async (id: string) =>
  (
    await one(
      su<{ robot_name: string | null }>(`select robot_name from public.learners where id = $1`, [
        id
      ])
    )
  ).robot_name;

describe('robot names (AP-c1, migration 0397)', () => {
  it('gives Grade 3 and up a robot name, and Grade R to 2 one only when they move up', async () => {
    const name = await robotOf(learner);
    expect(name).toMatch(NAME);
    const { id: junior } = await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Sipho M', 2, 'rocket', 'en', '1.0', 'male') as id`,
        [enrol]
      )
    );
    expect(await robotOf(junior)).toBeNull();
    await su(`update public.learners set grade = 3 where id = $1`, [junior]);
    const moved = await robotOf(junior);
    expect(moved).toMatch(NAME);
    expect(moved).not.toBe(name);
    // It never changes after that.
    await su(`update public.learners set grade = 5 where id = $1`, [learner]);
    expect(await robotOf(learner)).toBe(name);
    await expect(
      su(`update public.learners set robot_name = 'nope' where id = $1`, [learner])
    ).rejects.toThrow();
  });

  it('only the learner, their parent and their teacher read it; app roles have no column', async () => {
    const name = await robotOf(learner);
    expect(
      await asLearner<{ n: string }>(learner, 1, `select public.my_robot_name() as n`)
    ).toEqual([{ n: name }]);
    expect(
      await one(t.as<{ n: string }>(PARENT, `select public.learner_robot_name($1) as n`, [learner]))
    ).toEqual({ n: name });
    expect(
      await one(
        t.as<{ n: string }>(TEACHER, `select public.learner_robot_name($1) as n`, [learner])
      )
    ).toEqual({ n: name });
    expect(
      await t.as(PARENT, `select learner_id, robot_name from public.my_children_robot_names()`)
    ).toEqual([{ learner_id: learner, robot_name: name }]);
    expect(await t.as(STRANGER, `select * from public.my_children_robot_names()`)).toEqual([]);
    await expect(t.as(STRANGER, `select public.learner_robot_name($1)`, [learner])).rejects.toThrow(
      /teacher, coach or parent/
    );
    await expect(
      t.as(PARENT, `select robot_name from public.learners where id = $1`, [learner])
    ).rejects.toThrow(/permission denied/);
  });

  it('the sign-in service finds the learner by robot name, in any case, while they may sign in', async () => {
    const name = (await robotOf(learner)) ?? '';
    expect(
      await t.service(`select nickname from public.learner_for_robot_sign_in($1)`, [
        `  ${name.toLowerCase()} `
      ])
    ).toEqual([{ nickname: 'Thandi R' }]);
    expect(
      await t.service(`select * from public.learner_for_robot_sign_in('Rhino-0000x')`)
    ).toEqual([]);
    await expect(
      t.as(PARENT, `select * from public.learner_for_robot_sign_in($1)`, [name])
    ).rejects.toThrow(/permission denied/);
    // A locked parent account stops it, as for the class roster.
    await su(`update public.adults set locked_until = now() + interval '1 day'`);
    expect(await t.service(`select * from public.learner_for_robot_sign_in($1)`, [name])).toEqual(
      []
    );
  });
});
