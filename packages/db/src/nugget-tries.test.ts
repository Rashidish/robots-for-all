// Nuggets NG-d1 (migration 0536; docs/specs/nuggets.md NG-6, NG-2): a learner's tries at each
// Nugget on the server, and the teacher's "Where my class is stuck" counts.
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

const send = (learner: string, nugget: string, tries: number, goals: [boolean, boolean, boolean]) =>
  one(
    asLearner<{ kept: number }>(
      learner,
      `select public.record_nugget_tries($1, $2, $3, $4, $5) as kept`,
      [nugget, tries, ...goals]
    )
  ).then((r) => r.kept);

interface Stuck {
  nugget_id: string;
  fewer_than_10: boolean;
  tried: number | null;
  finished: number | null;
  median_tries: string | null;
  stuck_at: number | null;
}
const stuck = (cls: string, adult = TEACHER) =>
  t.as<Stuck>(adult, `select * from public.nuggets_class_stuck($1)`, [cls]);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other@example.org',
    [PARENT]: 'parent@example.org'
  });
});

describe('Nugget tries on the server (NG-d1)', () => {
  it('keeps the most tries and every goal reached, whatever order the sends come in', async () => {
    const { learners } = await classWith(1);
    const kid = learners[0] as string;
    expect(await send(kid, 'drive-to-gate', 3, [true, false, false])).toBe(3);
    expect(await send(kid, 'drive-to-gate', 2, [false, true, false])).toBe(3);
    expect(await send(kid, 'drive-to-gate', 5, [false, false, false])).toBe(5);
    const [row] = await asLearner(
      kid,
      `select tries, goal_1, goal_2, goal_3 from public.nugget_tries`
    );
    expect(row).toEqual({ tries: 5, goal_1: true, goal_2: true, goal_3: false });
  });

  it('refuses anyone but a signed-in learner, bad ids and bad counts', async () => {
    const { learners } = await classWith(1);
    const kid = learners[0] as string;
    await expect(
      t.as(TEACHER, `select public.record_nugget_tries('drive-to-gate', 1, true, false, false)`)
    ).rejects.toThrow(/signed-in learner/);
    await expect(send(kid, 'Drive_To', 1, [true, false, false])).rejects.toThrow(/Nugget id/);
    await expect(send(kid, 'drive-to-gate', 0, [true, false, false])).rejects.toThrow(/tries/);
    await expect(send(kid, 'drive-to-gate', 10001, [true, false, false])).rejects.toThrow(/tries/);
  });

  it('refuses without the parent’s record consent and while the module is off', async () => {
    const { learners } = await classWith(1);
    const kid = learners[0] as string;
    await t.db.exec(`update public.consents set withdrawn_at = now() where control = 'record'`);
    await expect(send(kid, 'drive-to-gate', 1, [true, false, false])).rejects.toThrow(/consent/);
    await t.db.exec(`update public.consents set withdrawn_at = null where control = 'record'`);
    await t.db.exec(`update public.module_switches set is_on = false where module = 'nuggets'`);
    await expect(send(kid, 'drive-to-gate', 1, [true, false, false])).rejects.toThrow(
      /switched off/
    );
  });

  it('is read by the learner, the parent and the class’s staff, and no one else', async () => {
    const { learners } = await classWith(2);
    const [a, b] = learners as [string, string];
    await send(a, 'drive-to-gate', 2, [true, false, false]);
    expect(await asLearner(a, `select nugget_id from public.nugget_tries`)).toHaveLength(1);
    expect(await asLearner(b, `select nugget_id from public.nugget_tries`)).toHaveLength(0);
    expect(await t.as(PARENT, `select nugget_id from public.nugget_tries`)).toHaveLength(1);
    expect(await t.as(TEACHER, `select nugget_id from public.nugget_tries`)).toHaveLength(1);
    expect(await t.as(OTHER_TEACHER, `select nugget_id from public.nugget_tries`)).toHaveLength(0);
  });
});

describe('Where my class is stuck (NG-6)', () => {
  it('shows "fewer than 10" and no figures when fewer than 10 tried', async () => {
    const { cls, learners } = await classWith(9);
    for (const l of learners) await send(l, 'drive-to-gate', 4, [false, false, false]);
    expect(await stuck(cls)).toEqual([
      {
        nugget_id: 'drive-to-gate',
        fewer_than_10: true,
        tried: null,
        finished: null,
        median_tries: null,
        stuck_at: null
      }
    ]);
  });

  it('counts tried and finished, the median tries and the goal most often not reached', async () => {
    const { cls, learners } = await classWith(11);
    // 4 never got it working (goal 1), 5 work but aren't short (goal 2), 2 have every goal.
    for (const [i, l] of learners.entries()) {
      const goals: [boolean, boolean, boolean] =
        i < 4 ? [false, false, false] : i < 9 ? [true, false, false] : [true, true, true];
      await send(l, 'drive-to-gate', i + 1, goals);
    }
    const [row] = await stuck(cls);
    expect(row).toMatchObject({
      nugget_id: 'drive-to-gate',
      fewer_than_10: false,
      tried: 11,
      finished: 7,
      stuck_at: 2
    });
    expect(Number(row?.median_tries)).toBe(6);
  });

  it('gives a tie to the earlier goal, and no stuck goal when everyone has every goal', async () => {
    const { cls, learners } = await classWith(10);
    for (const [i, l] of learners.entries()) {
      await send(l, 'square-dance', 2, i < 5 ? [false, false, false] : [true, false, false]);
      await send(l, 'drive-to-gate', 1, [true, true, true]);
    }
    const rows = await stuck(cls);
    expect(rows.find((r) => r.nugget_id === 'square-dance')?.stuck_at).toBe(1);
    expect(rows.find((r) => r.nugget_id === 'drive-to-gate')).toMatchObject({
      finished: 10,
      stuck_at: null
    });
  });

  it('is only for the class’s teachers and coaches', async () => {
    const { cls, learners } = await classWith(1);
    await expect(stuck(cls, OTHER_TEACHER)).rejects.toThrow(/teachers and coaches/);
    await expect(
      asLearner(learners[0] as string, `select * from public.nuggets_class_stuck($1)`, [cls])
    ).rejects.toThrow(/teachers and coaches/);
  });
});
