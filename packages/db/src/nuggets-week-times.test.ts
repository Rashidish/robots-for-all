// Nuggets NG-e3b (migration 0566; docs/specs/nuggets.md NG-16, NG-32): the weekly Nugget's best
// times, sent from the phone's timed mode, and the Fastest this week class board.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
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

const keep = (
  learner: string,
  nugget: string,
  stars: number,
  size: number | null = null,
  at = 'now()'
) =>
  one(
    asLearner<{ kept: number }>(
      learner,
      `select public.record_nugget_stars($1, $2, $3, ${at}) as kept`,
      [nugget, stars, size]
    )
  ).then((r) => r.kept);

const name = (learner: string, adjective: string, animal: string, n: number) =>
  asLearner(learner, `select public.set_nuggets_wall_name($1, $2, $3, $4)`, [
    learner,
    adjective,
    animal,
    n
  ]);

interface Row {
  place: number | null;
  adjective: string | null;
  animal: string | null;
  number: number | null;
  score: number | null;
  me: boolean;
  taking_part: number;
}
const BOARD = `select * from public.nuggets_class_board_by($1, $2, $3)`;
const board = (
  cls: string,
  way: string,
  view: string,
  who: { learner?: string; adult?: string } = { adult: TEACHER }
) =>
  who.learner
    ? asLearner<Row>(who.learner, BOARD, [cls, way, view])
    : t.as<Row>(who.adult as string, BOARD, [cls, way, view]);

const LAST_WEEK = `public.nuggets_week_start() - interval '1 day'`;

const ADJ = [
  'swift',
  'brave',
  'clever',
  'bright',
  'happy',
  'mighty',
  'quiet',
  'lucky',
  'busy',
  'gentle',
  'bold',
  'sunny'
];

/** Gives every learner a wall name, so they can be on the board. */
async function names(learners: string[]) {
  for (const [i, l] of learners.entries())
    await name(l, ADJ[i % ADJ.length] as string, 'kudu', i + 1);
}

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other.teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [TEACHER, OTHER_TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
});

const time = (learner: string, nugget: string, ms: number, at = 'now()') =>
  one(
    asLearner<{ kept: number }>(
      learner,
      `select public.record_nugget_week_time($1, $2, ${at}) as kept`,
      [nugget, ms]
    )
  ).then((r) => r.kept);

describe('times on the weekly Nugget (NG-e3b)', () => {
  it('keeps the best time this week, refuses last week and odd times', async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    expect(await time(kid, 'find-the-way', 42000)).toBe(42000);
    expect(await time(kid, 'find-the-way', 50000)).toBe(42000);
    expect(await time(kid, 'find-the-way', 31500)).toBe(31500);
    await expect(time(kid, 'find-the-way', 20000, LAST_WEEK)).rejects.toThrow(/this week/);
    await expect(time(kid, 'find-the-way', 500)).rejects.toThrow(/1 second to 1 hour/);
    await expect(time(kid, 'find-the-way', 4000000)).rejects.toThrow(/1 second to 1 hour/);
    await expect(time(kid, 'Not A Nugget', 4000)).rejects.toThrow(/no such Nugget/);
    // A time from the future counts as now.
    expect(await time(kid, 'find-the-way', 30000, `now() + interval '30 days'`)).toBe(30000);
    await expect(asLearner(kid, `select * from public.nugget_week_times`)).rejects.toThrow(
      /permission denied/
    );
    await expect(
      t.as(TEACHER, `select public.record_nugget_week_time('find-the-way', 30000, now())`)
    ).rejects.toThrow(/signed-in learner/);
  });

  it("deletes the learner's times from earlier weeks when a new one comes", async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    await time(kid, 'find-the-way', 42000);
    await t.owner(
      `update public.nugget_week_times set week_start = week_start - interval '7 days'`
    );
    await time(kid, 'line-up-the-posts', 42000);
    expect(
      await t.owner(`select nugget_id from public.nugget_week_times order by nugget_id`)
    ).toEqual([{ nugget_id: 'line-up-the-posts' }]);
  });
});

describe('Fastest this week (NG-32)', () => {
  it('ranks the smallest time first, on the Nugget most of the class timed', async () => {
    const { cls, learners } = await classWith(11);
    await names(learners);
    for (const [i, l] of learners.entries()) {
      // Ten timed the weekly Nugget; one phone on another build timed another Nugget, faster.
      if (i < 10) await time(l, 'find-the-way', 20000 + i * 1000);
      else await time(l, 'line-up-the-posts', 5000);
    }
    // A learner with no time this week is not on the board, however many stars.
    for (const l of learners) await keep(l, 'find-the-way', 3);
    const rows = await board(cls, 'fastest', 'week');
    expect(rows.map((r) => r.score)).toEqual(
      Array.from({ length: 10 }, (_, i) => 20000 + i * 1000)
    );
    expect(rows.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(rows[0]).toMatchObject({ adjective: 'swift', taking_part: 10 });
    await t.as(TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls]);
    const mine = await board(cls, 'fastest', 'week', { learner: learners[3] as string });
    expect(mine.find((r) => r.me)).toMatchObject({ place: 4, score: 23000 });
    const other = await board(cls, 'fastest', 'week', { learner: learners[10] as string });
    // The odd one out timed another Nugget: no row of their own.
    expect(other.some((r) => r.me)).toBe(false);
  });

  it('shares a place on a tie, shows no places under 10, and is for this week only', async () => {
    const { cls, learners } = await classWith(10);
    await names(learners);
    // A time comes from a program that worked, so its learner has a star too (a board's people).
    for (const l of learners) await keep(l, 'find-the-way', 1);
    for (const [i, l] of learners.entries()) if (i < 9) await time(l, 'find-the-way', 30000);
    expect(await board(cls, 'fastest', 'week')).toEqual([
      expect.objectContaining({ place: null, score: null, taking_part: 9 })
    ]);
    await time(learners[9] as string, 'find-the-way', 30000);
    const rows = await board(cls, 'fastest', 'week');
    expect(rows.map((r) => r.place)).toEqual(Array(10).fill(1));
    await expect(board(cls, 'fastest', 'all')).rejects.toThrow(/this week only/);
    await expect(board(cls, 'fastest', 'term')).rejects.toThrow(/this week only/);
  });

  it("keeps the parent's switch and who sees the board", async () => {
    const { cls, learners } = await classWith(10);
    await names(learners);
    for (const l of learners) {
      await keep(l, 'find-the-way', 1);
      await time(l, 'find-the-way', 40000);
    }
    const [kid] = learners as [string];
    await expect(board(cls, 'fastest', 'week', { learner: kid })).rejects.toThrow(
      /class's teachers/
    );
    await t.as(PARENT, `select public.set_nuggets_wall_hidden($1, true)`, [kid]);
    expect(await board(cls, 'fastest', 'week')).toEqual([
      expect.objectContaining({ place: null, taking_part: 9 })
    ]);
  });
});
