// Nuggets NG-e3b1 (migration 0569; docs/specs/nuggets.md NG-16, NG-32, NG-35, NG-38): the
// weekly Nugget's best times on the server and a class board of the fastest this week.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
const NUGGET = 'drive-to-the-gate';
let t: TestDb;

async function asLearner<T = Record<string, unknown>>(
  learner: string,
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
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

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

async function classWith(n: number): Promise<{ cls: string; learners: string[] }> {
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  const learners: string[] = [];
  for (let i = 0; i < n; i++) {
    const { id } = await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, 5, 'robot', 'en', $3, 'female') as id`,
        [enrol_token, `Kid${'abcdefghijklmnop'[i]}`, NOTICE]
      )
    );
    learners.push(id);
  }
  return { cls, learners };
}

const ADJ = ['swift', 'brave', 'clever', 'bright', 'happy', 'mighty', 'quiet', 'lucky'];

/** A wall name and one star each, so every learner can be on a board. */
async function ready(learners: string[]) {
  for (const [i, l] of learners.entries()) {
    await asLearner(l, `select public.set_nuggets_wall_name($1, $2, 'kudu', $3)`, [
      l,
      ADJ[i % ADJ.length],
      i + 1
    ]);
    await asLearner(l, `select public.record_nugget_stars($1, 1, null, now())`, [NUGGET]);
  }
}

const time = (learner: string, ms: number, at = 'now()', nugget = NUGGET) =>
  one(
    asLearner<{ kept: number | null }>(
      learner,
      `select public.record_nugget_time($1, $2, ${at}) as kept`,
      [nugget, ms]
    )
  ).then((r) => r.kept);

interface Row {
  place: number | null;
  adjective: string | null;
  ms: number | null;
  me: boolean;
  taking_part: number;
}
const FASTEST = `select * from public.nuggets_class_fastest($1, $2)`;
const board = (cls: string, who: { learner?: string; adult?: string } = { adult: TEACHER }) =>
  who.learner
    ? asLearner<Row>(who.learner, FASTEST, [cls, NUGGET])
    : t.as<Row>(who.adult as string, FASTEST, [cls, NUGGET]);

const LAST_WEEK = `public.nuggets_week_start() - interval '1 day'`;

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other.teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [TEACHER, OTHER_TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
});

describe('times on the server (NG-16)', () => {
  it("keeps the best time this week and drops an earlier week's", async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    expect(await time(kid, 42000)).toBe(42000);
    expect(await time(kid, 50000)).toBe(42000);
    expect(await time(kid, 31500)).toBe(31500);
    expect(await time(kid, 20000, LAST_WEEK)).toBeNull();
    expect(
      await t.owner(`select nugget_id, best_ms from public.nugget_week_times order by nugget_id`)
    ).toEqual([{ nugget_id: NUGGET, best_ms: 31500 }]);
    await expect(asLearner(kid, `select * from public.nugget_week_times`)).rejects.toThrow(
      /permission denied/
    );
  });

  it('a time in the future is kept as now', async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    await time(kid, 9000, `now() + interval '3 days'`);
    const [row] = await t.owner<{ ok: boolean }>(
      `select timed_at <= now() as ok from public.nugget_week_times`
    );
    expect(row?.ok).toBe(true);
  });

  it('refuses odd times, odd ids, adults and no signed-in learner', async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    await expect(time(kid, 500)).rejects.toThrow(/1 second to 1 hour/);
    await expect(time(kid, 3600001)).rejects.toThrow(/1 second to 1 hour/);
    await expect(time(kid, 5000, 'now()', 'Not An Id')).rejects.toThrow(/no such Nugget/);
    await expect(
      t.as(TEACHER, `select public.record_nugget_time($1, 5000, now())`, [NUGGET])
    ).rejects.toThrow(/signed-in learner/);
  });

  it("deletes the learner's times from before last week", async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    await t.owner(
      `insert into public.nugget_week_times (learner_id, nugget_id, week_start, best_ms, timed_at)
       values ($1, 'old-level', public.nuggets_week_start() - interval '21 days', 9000,
               public.nuggets_week_start() - interval '20 days')`,
      [kid]
    );
    await time(kid, 9000);
    expect(await t.owner(`select nugget_id from public.nugget_week_times`)).toEqual([
      { nugget_id: NUGGET }
    ]);
  });
});

describe('fastest this week (NG-32, NG-35, NG-38)', () => {
  it('ranks the smallest times first, top 10, ties shared', async () => {
    const { cls, learners } = await classWith(12);
    await ready(learners);
    for (const [i, l] of learners.entries()) await time(l, 10000 + Math.min(i, 10) * 1000);
    const rows = await board(cls);
    expect(rows).toHaveLength(10);
    expect(rows.map((r) => r.ms)).toEqual([
      10000, 11000, 12000, 13000, 14000, 15000, 16000, 17000, 18000, 19000
    ]);
    expect(rows.every((r) => r.taking_part === 12 && !r.me)).toBe(true);

    await t.as(TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls]);
    const mine = await board(cls, { learner: learners[11] as string });
    expect(mine.find((r) => r.me)).toMatchObject({ place: 11, ms: 20000 });
  });

  it('only this week and only the Nugget asked for count', async () => {
    const { cls, learners } = await classWith(10);
    await ready(learners);
    for (const [i, l] of learners.entries()) {
      if (i < 9) await time(l, 15000);
      else await time(l, 12000, 'now()', 'another-level');
    }
    expect(await board(cls)).toEqual([
      expect.objectContaining({ place: null, ms: null, taking_part: 9 })
    ]);
  });

  it("keeps every rule of the board: who sees it, the module, the parent's switch", async () => {
    const { cls, learners } = await classWith(10);
    await ready(learners);
    for (const l of learners) await time(l, 15000);
    const [kid] = learners as [string];
    await expect(board(cls, { learner: kid })).rejects.toThrow(/class's teachers/);
    await expect(board(cls, { adult: OTHER_TEACHER })).rejects.toThrow(/class's teachers/);
    await t.as(PARENT, `select public.set_nuggets_wall_hidden($1, true)`, [kid]);
    expect(await board(cls)).toEqual([expect.objectContaining({ place: null, taking_part: 9 })]);
    // The hidden learner still sees their own time, with no place.
    await t.as(TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls]);
    expect(await board(cls, { learner: kid })).toEqual([
      expect.objectContaining({ me: true, ms: 15000, place: null })
    ]);
    await expect(t.as(TEACHER, FASTEST, [cls, 'Bad Id'])).rejects.toThrow(/no such Nugget/);
  });
});
