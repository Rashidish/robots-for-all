// Junior stories step 5 (migration 0033): teachers and parents set stories for a class or family.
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
const setStories = (who: string, list: unknown, c = cls) =>
  t.as(who, `select public.set_class_stories($1, $2::jsonb)`, [c, JSON.stringify(list)]);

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

describe('story sets (migration 0033)', () => {
  it('a teacher sets stories; the class’s learners see them; setting again replaces them', async () => {
    await setStories(TEACHER, [
      { story: 'my-morning', scene: 'neighbourhood' },
      { story: 'say-no', scene: null }
    ]);
    expect(
      await asLearner(`select story_id, scene from public.my_story_sets() order by 1`)
    ).toEqual([
      { story_id: 'my-morning', scene: 'neighbourhood' },
      { story_id: 'say-no', scene: null }
    ]);
    expect(
      await t.as(TEACHER, `select story_id from public.class_story_sets order by 1`)
    ).toHaveLength(2);
    await setStories(TEACHER, [{ story: 'busy-bee' }]);
    expect(await asLearner(`select story_id from public.my_story_sets()`)).toEqual([
      { story_id: 'busy-bee' }
    ]);
  });

  it('only the class’s staff can set or read them; nothing is stored about a child', async () => {
    await expect(setStories(OTHER_TEACHER, [{ story: 'busy-bee' }])).rejects.toThrow(
      /teachers, coaches or guardians/
    );
    await expect(setStories(PARENT, [{ story: 'busy-bee' }])).rejects.toThrow(
      /teachers, coaches or guardians/
    );
    await setStories(TEACHER, [{ story: 'busy-bee' }]);
    expect(await t.as(OTHER_TEACHER, `select * from public.class_story_sets`)).toEqual([]);
    expect(await t.as(PARENT, `select * from public.class_story_sets`)).toEqual([]);
    await expect(
      t.as(TEACHER, `insert into public.class_story_sets (class_id, story_id) values ($1, 'x')`, [
        cls
      ])
    ).rejects.toThrow(/permission denied/);
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'class_story_sets' order by 1`
    );
    expect(cols.map((c) => c.column_name)).toEqual([
      'class_id',
      'scene',
      'set_at',
      'set_by',
      'story_id'
    ]);
  });

  it('refuses bad story ids and scenes; another learner sees nothing', async () => {
    await expect(setStories(TEACHER, [{ story: 'Say No!' }])).rejects.toThrow();
    await expect(setStories(TEACHER, [{ story: 'say-no', scene: 'moon' }])).rejects.toThrow();
    await expect(setStories(TEACHER, { story: 'say-no' })).rejects.toThrow(/list/);
    await setStories(TEACHER, [{ story: 'say-no' }]);
    expect(await asLearner(`select * from public.my_story_sets()`, crypto.randomUUID())).toEqual(
      []
    );
  });
});
