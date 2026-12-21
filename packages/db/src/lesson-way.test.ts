// Learn your way LW-a3 (migration 0310; docs/specs/learn-your-way.md LW-3, LW-17): the default way
// into lessons for whoever is signed in, and the learning style setting they can change.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let cls: string;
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
const way = (who: string) =>
  asLearner<{ w: { chosen: string | null; default: string | null } }>(
    who,
    `select public.my_lesson_way() as w`
  ).then((r) => r[0]?.w);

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
});

describe('the way into lessons (LW-3, LW-17)', () => {
  it('opens a learner in a school class on For School, and keeps their own choice', async () => {
    expect(await way(learner)).toEqual({ chosen: null, default: 'school', level: null, kit: null });
    await asLearner(learner, `select public.set_my_lesson_way('you')`);
    expect(await way(learner)).toEqual({
      chosen: 'you',
      default: 'school',
      level: null,
      kit: null
    });
    await expect(asLearner(learner, `select public.set_my_lesson_way('grade')`)).rejects.toThrow(
      /school or you/
    );
  });

  it("shows a school's teachers both buttons and opens a parent on For You", async () => {
    const adult = (who: string) =>
      one(t.as<{ w: unknown }>(who, `select public.my_lesson_way() as w`)).then((r) => r.w);
    expect(await adult(TEACHER)).toEqual({ chosen: null, default: null, level: null, kit: null });
    expect(await adult(PARENT)).toEqual({ chosen: null, default: 'you', level: null, kit: null });
    await t.as(PARENT, `select public.set_my_lesson_way('school')`);
    expect(await adult(PARENT)).toEqual({
      chosen: 'school',
      default: 'you',
      level: null,
      kit: null
    });
    // A setting only: nobody reads the table directly.
    await expect(t.as(PARENT, `select * from public.lesson_way_settings`)).rejects.toThrow(
      /permission denied/
    );
  });

  // LW-b2 (migration 0311): the start quiz keeps only its suggested level and the kit.
  it('keeps the start quiz level and kit, and nothing else', async () => {
    await asLearner(learner, `select public.set_my_start('explorer', 'cardboard')`);
    expect(await way(learner)).toEqual({
      chosen: null,
      default: 'school',
      level: 'explorer',
      kit: 'cardboard'
    });
    await asLearner(learner, `select public.set_my_lesson_way('you')`);
    expect(await way(learner)).toEqual({
      chosen: 'you',
      default: 'school',
      level: 'explorer',
      kit: 'cardboard'
    });
    await expect(
      asLearner(learner, `select public.set_my_start('grade', 'cardboard')`)
    ).rejects.toThrow(/unknown level/);
    await expect(
      asLearner(learner, `select public.set_my_start('maker', 'laptop')`)
    ).rejects.toThrow(/unknown kit/);
    await t.as(PARENT, `select public.set_my_start('maker', 'microbit')`);
    expect(
      await one(t.as<{ w: unknown }>(PARENT, `select public.my_lesson_way() as w`)).then((r) => r.w)
    ).toEqual({ chosen: null, default: 'you', level: 'maker', kit: 'microbit' });
  });
});
