// Impact reporting IR-5 (migration 0041; spec §4.3, §4.4): before-and-after check scores on the
// answer sheet record, the teacher confidence check, and both counted in stats_daily.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

async function asLearner<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  const claims = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: learner,
    sv: 1
  });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

const record = (id: string, before: number | null, after: number | null, total: number | null) =>
  asLearner(
    `insert into public.sheet_records (id, learner_id, lesson_id, sheet_code, steps_done, i_can,
       built_working, recorded_at, check_before, check_after, check_total)
     values ($1, $2, 'p2-mcu-01', 'p2-mcu-01-81feed', 9, array[true, true], true, now(), $3, $4, $5)`,
    [id, learner, before, after, total]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 4, 'rocket', 'en', '1.1', 'female') as id`,
      [enrol_token]
    )
  ));
});

describe('check scores on the answer sheet record (§4.3)', () => {
  it('a learner records both scores with the sheet; nonsense scores are refused', async () => {
    await record('a'.repeat(32), 1, 4, 4);
    await record('b'.repeat(32), null, null, null);
    await record('c'.repeat(32), 2, null, 3);
    expect(
      await t.owner(
        `select check_before, check_after, check_total from public.sheet_records order by id`
      )
    ).toEqual([
      { check_before: 1, check_after: 4, check_total: 4 },
      { check_before: null, check_after: null, check_total: null },
      { check_before: 2, check_after: null, check_total: 3 }
    ]);
    await expect(record('d'.repeat(32), 5, 1, 4)).rejects.toThrow(/check_scores/);
    await expect(record('e'.repeat(32), 1, 1, 9)).rejects.toThrow(/check_scores/);
    await expect(record('f'.repeat(32), 1, 1, null)).rejects.toThrow(/check_scores/);
    await expect(record('0'.repeat(32), null, null, 4)).rejects.toThrow(/check_scores/);
  });

  it('counts only the change: better, same or worse, by lesson', async () => {
    await record('a'.repeat(32), 1, 4, 4);
    await record('b'.repeat(32), 3, 3, 4);
    await record('c'.repeat(32), 2, null, 4);
    await t.service(`select public.build_stats()`);
    expect(
      await t.owner(
        `select item, kind, value::int as value from public.stats_daily
          where measure = 'learning_gain' order by kind`
      )
    ).toEqual([
      { item: 'p2-mcu-01', kind: 'better', value: 1 },
      { item: 'p2-mcu-01', kind: 'same', value: 1 }
    ]);
  });
});

describe('teacher confidence (§4.4)', () => {
  const due = (user: string, day: string) =>
    one(
      t.owner<{ due: string | null }>(`select public.confidence_due_on($1, $2::date) as due`, [
        user,
        day
      ])
    ).then((r) => r.due);

  it('is due at the start and end of a term, for teachers and coaches only', async () => {
    expect(await due(TEACHER, '2027-01-10')).toBe('start');
    expect(await due(TEACHER, '2027-02-20')).toBeNull();
    expect(await due(TEACHER, '2027-03-20')).toBe('end');
    expect(await due(PARENT, '2027-01-10')).toBeNull();
    expect(
      await one(t.owner<{ term: string }>(`select public.term_of('2027-11-03') as term`))
    ).toEqual({ term: '2027-T4' });
  });

  it('is asked at most twice a term: an answer or "not now" each time', async () => {
    const now = await t.as<{ due: string | null }>(
      TEACHER,
      `select public.confidence_due() as due`
    );
    const moment = now[0]?.due ?? null;
    if (moment === null) {
      await expect(t.as(TEACHER, `select public.answer_confidence('start', 3, 4)`)).rejects.toThrow(
        /no confidence check is due/
      );
      return;
    }
    await expect(
      t.as(TEACHER, `select public.answer_confidence($1, 3, 9)`, [moment])
    ).rejects.toThrow(/1 to 5/);
    await expect(
      t.as(TEACHER, `select public.answer_confidence($1, 3, null)`, [moment])
    ).rejects.toThrow(/1 to 5/);
    await expect(
      t.as(PARENT, `select public.answer_confidence($1, 3, 4)`, [moment])
    ).rejects.toThrow(/no confidence check is due/);
    await t.as(TEACHER, `select public.answer_confidence($1, 2, 5)`, [moment]);
    expect(await t.as(TEACHER, `select public.confidence_due() as due`)).toEqual([{ due: null }]);
    await expect(
      t.as(TEACHER, `select public.answer_confidence($1, null, null)`, [moment])
    ).rejects.toThrow(/no confidence check is due/);
    await expect(t.as(TEACHER, `select * from public.teacher_confidence`)).rejects.toThrow(
      /permission/
    );

    await t.service(`select public.build_stats()`);
    expect(
      await t.owner(
        `select item, kind, user_type, province, value::int as value from public.stats_daily
          where measure = 'teacher_confidence' order by kind`
      )
    ).toEqual([
      { item: moment, kind: 'caps_high', user_type: 'teacher', province: null, value: 1 },
      { item: moment, kind: 'teaching_low', user_type: 'teacher', province: null, value: 1 }
    ]);
  });

  it('"not now" is remembered and never counted', async () => {
    await t.owner(
      `insert into public.teacher_confidence (user_id, term, moment) values ($1, '2026-T3', 'end')`,
      [TEACHER]
    );
    await t.service(`select public.build_stats()`);
    expect(
      await t.owner(
        `select count(*)::int as n from public.stats_daily where measure = 'teacher_confidence'`
      )
    ).toEqual([{ n: 0 }]);
  });
});
