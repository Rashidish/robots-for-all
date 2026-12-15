// Try it challenges set for a class (machines TI-c2c1, migration 0210).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
let t: TestDb;
let cls: string;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
async function asLearner<T = Record<string, unknown>>(sql: string, who = learner) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const setChallenges = (who: string, list: unknown, c = cls) =>
  t.as(who, `select public.set_class_challenges($1, $2::jsonb)`, [c, JSON.stringify(list)]);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other.teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  );
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 1', 'R-2', 'en') as id`, [
      org
    ])
  ));
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Bee', 1, 'robot', 'en', $2, 'female') as id`,
      [enrol_token, NOTICE]
    )
  ));
});

describe('class challenge sets (migration 0210)', () => {
  it('a teacher sets challenges; the class’s learners see them; setting again replaces them', async () => {
    await setChallenges(TEACHER, [
      { challenge: 'gentle_lift', target: 12 },
      { challenge: 'slow_and_strong', target: null }
    ]);
    expect(
      await asLearner<{ challenge_id: string; target: string | null }>(
        `select challenge_id, target::float8 as target from public.my_challenge_sets() order by 1`
      )
    ).toEqual([
      { challenge_id: 'gentle_lift', target: 12 },
      { challenge_id: 'slow_and_strong', target: null }
    ]);
    expect(
      await t.as(TEACHER, `select challenge_id from public.class_challenge_sets order by 1`)
    ).toHaveLength(2);
    await setChallenges(TEACHER, [{ challenge: 'big_lift' }]);
    expect(await asLearner(`select challenge_id from public.my_challenge_sets()`)).toEqual([
      { challenge_id: 'big_lift' }
    ]);
  });

  it('only the class’s staff can set or read them; nothing is stored about a child', async () => {
    await expect(setChallenges(OTHER_TEACHER, [{ challenge: 'big_lift' }])).rejects.toThrow(
      /teachers, coaches or guardians/
    );
    await expect(setChallenges(PARENT, [{ challenge: 'big_lift' }])).rejects.toThrow(
      /teachers, coaches or guardians/
    );
    await setChallenges(TEACHER, [{ challenge: 'big_lift' }]);
    expect(await t.as(OTHER_TEACHER, `select * from public.class_challenge_sets`)).toEqual([]);
    expect(await t.as(PARENT, `select * from public.class_challenge_sets`)).toEqual([]);
    await expect(
      t.as(
        TEACHER,
        `insert into public.class_challenge_sets (class_id, challenge_id) values ($1, 'x')`,
        [cls]
      )
    ).rejects.toThrow(/permission denied/);
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'class_challenge_sets' order by 1`
    );
    expect(cols.map((c) => c.column_name)).toEqual([
      'challenge_id',
      'class_id',
      'set_at',
      'set_by',
      'target'
    ]);
  });

  it('refuses bad ids, targets and lists; another learner sees nothing', async () => {
    await expect(setChallenges(TEACHER, [{ challenge: 'Big Lift!' }])).rejects.toThrow();
    await expect(setChallenges(TEACHER, [{ challenge: 'big_lift', target: '5' }])).rejects.toThrow(
      /number/
    );
    await expect(setChallenges(TEACHER, { challenge: 'big_lift' })).rejects.toThrow(/list/);
    await setChallenges(TEACHER, [{ challenge: 'big_lift' }]);
    expect(
      await asLearner(`select * from public.my_challenge_sets()`, crypto.randomUUID())
    ).toEqual([]);
  });
});
