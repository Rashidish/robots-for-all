// Nuggets NG-e3a (migration 0565; docs/specs/nuggets.md NG-32, NG-33): more ways onto a class
// board (most stars, shortest solutions, most improved) and its time views (all time, this week,
// this term).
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

describe('star gains (NG-e3a)', () => {
  it('notes each rise from how many to how many, never a fall or a resend', async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    await keep(kid, 'drive-to-the-gate', 1);
    await keep(kid, 'drive-to-the-gate', 1);
    await keep(kid, 'drive-to-the-gate', 3);
    await keep(kid, 'drive-to-the-gate', 2);
    expect(
      await t.owner(
        `select from_stars, to_stars from public.nugget_star_gains order by gained_at, to_stars`
      )
    ).toEqual([
      { from_stars: 0, to_stars: 1 },
      { from_stars: 1, to_stars: 3 }
    ]);
    await expect(asLearner(kid, `select * from public.nugget_star_gains`)).rejects.toThrow(
      /permission denied/
    );
  });
});

describe('ways and time views (NG-32, NG-33)', () => {
  it('most stars this week counts only what went up since Monday', async () => {
    const { cls, learners } = await classWith(10);
    await names(learners);
    for (const [i, l] of learners.entries()) {
      await keep(l, 'old-level', 3, null, LAST_WEEK);
      if (i > 0) await keep(l, 'new-level', i > 5 ? 3 : 1);
    }
    const all = await board(cls, 'stars', 'all');
    expect(all[0]).toMatchObject({ score: 6, taking_part: 10 });
    const week = await board(cls, 'stars', 'week');
    // The first learner gained nothing this week, so is not on this week's board: 9 people.
    expect(week).toEqual([expect.objectContaining({ place: null, score: null, taking_part: 9 })]);
    await t.as(TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls]);
    const mine = await board(cls, 'stars', 'week', { learner: learners[9] as string });
    expect(mine).toEqual([expect.objectContaining({ me: true, score: 3, place: null })]);
  });

  it('most improved counts only stars gained on Nuggets already solved', async () => {
    const { cls, learners } = await classWith(10);
    await names(learners);
    for (const [i, l] of learners.entries()) {
      await keep(l, 'first-level', 1, null, LAST_WEEK);
      await keep(l, 'second-level', 3);
      if (i >= 5) await keep(l, 'first-level', i >= 8 ? 3 : 2);
    }
    const all = await board(cls, 'improved', 'all');
    // Only five improved: no ranks.
    expect(all).toEqual([expect.objectContaining({ place: null, taking_part: 5 })]);
    for (const l of learners.slice(0, 5)) await keep(l, 'first-level', 2);
    const now = await board(cls, 'improved', 'week');
    expect(now.map((r) => r.score)).toEqual([2, 2, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(now.map((r) => r.place)).toEqual([1, 1, 3, 3, 3, 3, 3, 3, 3, 3]);
  });

  it('shortest solutions: Nuggets solved with the smallest program, ties shared, all time only', async () => {
    const { cls, learners } = await classWith(10);
    await names(learners);
    const levels = ['level-a', 'level-b', 'level-c', 'level-d', 'level-e'];
    for (const [i, l] of learners.entries()) {
      // Learner i holds the smallest program for level i % 5; level-a's is shared by 0 and 5.
      for (const [n, level] of levels.entries()) await keep(l, level, 3, i % 5 === n ? 2 : 6);
      // Only learner 9 has a program for level-f: all time, it is the smallest there is.
      if (i === 9) await keep(l, 'level-f', 3, 40);
    }
    const rows = await board(cls, 'shortest', 'all');
    expect(rows.map((r) => r.score)).toEqual([2, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(rows[0]).toMatchObject({ place: 1, adjective: 'gentle', taking_part: 10 });
    expect(rows[1]).toMatchObject({ place: 2 });
    await expect(board(cls, 'shortest', 'week')).rejects.toThrow(/all time only/);
  });

  it('this term starts at the latest term date; no term dates, no term board', async () => {
    const { cls, learners } = await classWith(10);
    await names(learners);
    for (const l of learners) {
      await keep(l, 'old-level', 2, null, `now() - interval '60 days'`);
      await keep(l, 'new-level', 1);
    }
    await expect(board(cls, 'stars', 'term')).rejects.toThrow(/no term dates/);
    await t.owner(
      `insert into public.allowance_terms (level, starts, reason)
       values ('platform', array[(current_date - 400), (current_date - 30), (current_date + 60)]::date[], 'school calendar')`
    );
    const term = await board(cls, 'stars', 'term');
    expect(term.map((r) => r.score)).toEqual(Array(10).fill(1));
    expect((await board(cls, 'stars', 'all'))[0]).toMatchObject({ score: 3 });
  });

  it("keeps every rule of the board: who sees it, wall names, the parent's switch", async () => {
    const { cls, learners } = await classWith(10);
    await names(learners);
    for (const l of learners) await keep(l, 'level-a', 2);
    const [kid] = learners as [string];
    await expect(board(cls, 'stars', 'week', { learner: kid })).rejects.toThrow(/class's teachers/);
    await expect(board(cls, 'stars', 'week', { adult: OTHER_TEACHER })).rejects.toThrow(
      /class's teachers/
    );
    await t.as(PARENT, `select public.set_nuggets_wall_hidden($1, true)`, [kid]);
    expect(await board(cls, 'stars', 'week')).toEqual([
      expect.objectContaining({ place: null, taking_part: 9 })
    ]);
    await expect(board(cls, 'most', 'all')).rejects.toThrow(/stars, shortest or improved/);
    await expect(board(cls, 'stars', 'year')).rejects.toThrow(/all time, this week/);
  });

  it('the old most-stars board is the same as stars, all time', async () => {
    const { cls, learners } = await classWith(10);
    await names(learners);
    for (const [i, l] of learners.entries()) await keep(l, 'level-a', 1 + (i % 3));
    const old = await t.as(TEACHER, `select * from public.nuggets_class_board($1)`, [cls]);
    const now = await board(cls, 'stars', 'all');
    expect(old.map((r) => r.stars)).toEqual(now.map((r) => r.score));
  });

  it('the week starts on Monday at midnight, South African time', async () => {
    const [row] = await t.owner<{ s: string }>(
      `select public.nuggets_week_start('2026-12-30 10:00+00')::text as s`
    );
    expect(row?.s).toMatch(/^2026-12-27 22:00:00/);
    const [early] = await t.owner<{ s: string }>(
      `select public.nuggets_week_start('2026-12-27 23:00+00')::text as s`
    );
    expect(early?.s).toMatch(/^2026-12-27 22:00:00/);
  });
});
