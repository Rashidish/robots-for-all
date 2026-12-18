// Board care first (migration 0270, board-care spec BC-3): the class mark, the learner's own record
// and a finished answer sheet each open coding, lab and hardware lessons.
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
const enrol = async (name: string) =>
  (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, 5, 'rocket', 'en', '1.0', 'female') as id`,
        [token, name]
      )
    )
  ).id;
const done = (who: string) =>
  asLearner<{ done: boolean }>(who, `select public.my_board_care_done() as done`).then(
    (r) => r[0]?.done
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
  learner = await enrol('Thandi R');
  second = await enrol('Sipho M');
});

describe('Board care first (migration 0270)', () => {
  it('a teacher marks Board care done on paper for the class', async () => {
    expect(await done(learner)).toBe(false);
    await t.as(TEACHER, `select public.mark_taught_on_paper($1, null, 'p2-care-01')`, [cls]);
    expect(await done(learner)).toBe(true);
    expect(await done(second)).toBe(true);
    await t.as(TEACHER, `select public.unmark_taught_on_paper($1, $2, 'p2-care-01')`, [
      cls,
      second
    ]);
    expect(await done(second)).toBe(false);
  });

  it('a Microcontroller basics mark does not count as Board care', async () => {
    await t.as(TEACHER, `select public.mark_taught_on_paper($1, null, 'p2-mcu-01')`, [cls]);
    expect(await done(learner)).toBe(false);
    await expect(
      t.as(TEACHER, `select public.mark_taught_on_paper($1, null, 'p1-crank-01')`, [cls])
    ).rejects.toThrow(/p2-care-01/);
  });

  it('the learner records it once, for themselves only', async () => {
    await asLearner(learner, `select public.record_my_board_care()`);
    await asLearner(learner, `select public.record_my_board_care()`);
    expect(await done(learner)).toBe(true);
    expect(await done(second)).toBe(false);
    expect(
      await asLearner<{ learner_id: string }>(
        second,
        `select learner_id from public.board_care_done`
      )
    ).toEqual([]);
    await expect(t.as(TEACHER, `select public.record_my_board_care()`)).rejects.toThrow(
      /signed-in learner/
    );
  });

  it('a finished Board care sheet counts; a revoked one does not', async () => {
    await asLearner(
      learner,
      `insert into public.sheet_records (id, learner_id, lesson_id, sheet_code, steps_done, i_can,
         built_working, recorded_at)
       values ($1, $2, 'p2-care-01', 'p2-care-01-aaaaaa', 5, array[true, true, true], true, now())`,
      ['d'.repeat(64), learner]
    );
    expect(await done(learner)).toBe(true);
    await t.owner(`update public.sheet_records set revoked_at = now()`);
    expect(await done(learner)).toBe(false);
  });
});
