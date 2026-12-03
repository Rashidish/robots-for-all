// Impact reporting IR-5b (migration 0042): the Junior picture check, recorded by the class's
// teacher before and after a Junior lesson, read like observations, counted in learning_gain.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const OTHER_PARENT = '00000000-0000-4000-8000-000000000022';

let t: TestDb;
let cls: string;
let learner: string;
const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const today = () => new Date().toISOString().slice(0, 10);

const check = (
  who: string,
  over: {
    id?: string;
    moment?: string;
    total?: number;
    score?: number;
    on?: string;
    lesson?: string;
  } = {}
) =>
  t.as(who, `select public.record_junior_check($1, $2, $3, $4, $5, $6, $7, $8::date)`, [
    over.id ?? 'a'.repeat(64),
    cls,
    learner,
    over.lesson ?? 'j-tap-01',
    over.moment ?? 'before',
    over.total ?? 3,
    over.score ?? 1,
    over.on ?? today()
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other.teacher@example.org',
    [PARENT]: 'parent@example.org',
    [OTHER_PARENT]: 'other.parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [TEACHER, OTHER_TEACHER, PARENT, OTHER_PARENT])
    await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  );
  ({ id: cls } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.create_class($1, 'Grade R Bees', 'R-2', 'zu') as id`,
      [org]
    )
  ));
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Bee', 0, 'robot', 'zu', '1.1', 'female') as id`,
      [enrol_token]
    )
  ));
});

describe('Junior picture checks (migration 0042)', () => {
  it('the class teacher records before and after; repeats are harmless', async () => {
    await check(TEACHER);
    await check(TEACHER);
    await check(TEACHER, { id: 'b'.repeat(64), moment: 'after', score: 3 });
    expect(
      await t.as(TEACHER, `select moment, score, total from public.junior_checks order by moment`)
    ).toEqual([
      { moment: 'after', score: 3, total: 3 },
      { moment: 'before', score: 1, total: 3 }
    ]);
    expect(await t.as(PARENT, `select moment from public.junior_checks`)).toHaveLength(2);
    expect(await t.as(OTHER_PARENT, `select moment from public.junior_checks`)).toHaveLength(0);
    expect(await t.as(OTHER_TEACHER, `select moment from public.junior_checks`)).toHaveLength(0);
  });

  it('refuses other teachers, nonsense scores and lessons, and dates out of range', async () => {
    await expect(check(OTHER_TEACHER)).rejects.toThrow(/only the class's teacher/);
    await expect(check(PARENT)).rejects.toThrow(/only the class's teacher/);
    await expect(check(TEACHER, { score: 4 })).rejects.toThrow(/junior_checks_score/);
    await expect(check(TEACHER, { total: 2, score: 1 })).rejects.toThrow(/total_check/);
    await expect(check(TEACHER, { moment: 'during' })).rejects.toThrow(/moment_check/);
    await expect(check(TEACHER, { lesson: 'p1-crank-01' })).rejects.toThrow(/lesson_id_check/);
    await expect(check(TEACHER, { on: '2099-01-01' })).rejects.toThrow(/not the future/);
    await expect(
      t.as(TEACHER, `insert into public.junior_checks (id) values ('${'c'.repeat(64)}')`)
    ).rejects.toThrow(/permission/);
  });

  it('counts the change in learning_gain, from the latest before and after', async () => {
    await check(TEACHER, { score: 0 });
    await check(TEACHER, { id: 'b'.repeat(64), score: 1 });
    await check(TEACHER, { id: 'c'.repeat(64), moment: 'after', score: 3 });
    await t.service(`select public.build_stats()`);
    expect(
      await t.owner(
        `select item, kind, grade, gender, value::int as value from public.stats_daily
          where measure = 'learning_gain'`
      )
    ).toEqual([{ item: 'j-tap-01', kind: 'better', grade: 0, gender: 'female', value: 1 }]);
    // Run again the same day: rebuilt, not added twice.
    await t.service(`select public.build_stats()`);
    expect(
      await t.owner(
        `select sum(value)::int as n from public.stats_daily where measure = 'learning_gain'`
      )
    ).toEqual([{ n: 1 }]);
  });

  it('a check of a different length is not compared', async () => {
    await check(TEACHER, { total: 3, score: 1 });
    await check(TEACHER, { id: 'b'.repeat(64), moment: 'after', total: 4, score: 4 });
    await t.service(`select public.build_stats()`);
    expect(
      await t.owner(
        `select count(*)::int as n from public.stats_daily where measure = 'learning_gain'`
      )
    ).toEqual([{ n: 0 }]);
  });
});
