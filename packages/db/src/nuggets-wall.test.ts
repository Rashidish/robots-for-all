// Nuggets NG-e1 (migration 0529; docs/specs/nuggets.md NG-31, NG-35 to NG-39): Nugget stars on
// the server, wall names from the word list, the parent's switch, who sees a class board, the
// small-board rule and the module.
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

const keep = (learner: string, nugget: string, stars: number, size: number | null = null) =>
  one(
    asLearner<{ kept: number }>(
      learner,
      `select public.record_nugget_stars($1, $2, $3, now()) as kept`,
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
  stars: number | null;
  me: boolean;
  taking_part: number;
}
const board = (cls: string, who: { learner?: string; adult?: string }) =>
  who.learner
    ? asLearner<Row>(who.learner, `select * from public.nuggets_class_board($1)`, [cls])
    : t.as<Row>(who.adult as string, `select * from public.nuggets_class_board($1)`, [cls]);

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

/** Gives learner i a wall name and i + 1 Nuggets at 1 star each, so later ones rank higher. */
async function play(learners: string[]) {
  for (const [i, l] of learners.entries()) {
    await name(l, ADJ[i % ADJ.length] as string, 'rhino', i + 1);
    for (let k = 0; k <= i; k++) await keep(l, `level-${'abcdefghijklmnop'[k]}`, 1);
  }
}

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other.teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [TEACHER, OTHER_TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
});

describe('Nugget stars (NG-2)', () => {
  it('keeps the best stars and the smallest working size; stars never go down', async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    expect(await keep(kid, 'drive-to-the-gate', 2, 9)).toBe(2);
    expect(await keep(kid, 'drive-to-the-gate', 1, 6)).toBe(2);
    expect(await keep(kid, 'drive-to-the-gate', 3, null)).toBe(3);
    expect(await asLearner(kid, `select nugget_id, stars, size from public.nugget_stars`)).toEqual([
      { nugget_id: 'drive-to-the-gate', stars: 3, size: 6 }
    ]);
  });

  it('refuses bad stars, ids and writers', async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    await expect(keep(kid, 'drive-to-the-gate', 4)).rejects.toThrow(/1, 2 or 3/);
    await expect(keep(kid, 'Drive 1', 2)).rejects.toThrow(/check constraint/);
    await expect(
      t.as(PARENT, `select public.record_nugget_stars('drive-to-the-gate', 3, null, now())`)
    ).rejects.toThrow(/signed-in learner/);
    await expect(
      asLearner(
        kid,
        `insert into public.nugget_stars (learner_id, nugget_id, stars, solved_at)
         values ($1, 'drive-to-the-gate', 3, now())`,
        [kid]
      )
    ).rejects.toThrow(/permission denied/);
  });

  it('the parent and the class teacher read them; another teacher does not', async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    await keep(kid, 'drive-to-the-gate', 2);
    expect(await t.as(PARENT, `select stars from public.nugget_stars`)).toEqual([{ stars: 2 }]);
    expect(await t.as(TEACHER, `select stars from public.nugget_stars`)).toEqual([{ stars: 2 }]);
    expect(await t.as(OTHER_TEACHER, `select stars from public.nugget_stars`)).toEqual([]);
  });

  it('stops when the nuggets module is off', async () => {
    const { learners } = await classWith(1);
    await t.owner(`update public.module_switches set is_on = false where module = 'nuggets'`);
    await expect(keep(learners[0] as string, 'drive-to-the-gate', 2)).rejects.toThrow(
      /switched off/
    );
  });
});

describe('wall names (NG-36)', () => {
  it('come only from the word list, set by the learner or the parent', async () => {
    const { learners } = await classWith(1);
    const [kid] = learners as [string];
    await name(kid, 'swift', 'rhino', 42);
    expect(
      await t.as(PARENT, `select wall_adjective, wall_animal, wall_number from public.learners`)
    ).toEqual([{ wall_adjective: 'swift', wall_animal: 'rhino', wall_number: 42 }]);
    await t.as(PARENT, `select public.set_nuggets_wall_name($1, 'brave', 'kudu', 7)`, [kid]);
    await expect(name(kid, 'thandi', 'rhino', 4)).rejects.toThrow(/word list/);
    await expect(name(kid, 'swift', 'sizweprimary', 4)).rejects.toThrow(/word list/);
    await expect(name(kid, 'swift', 'rhino', 821234)).rejects.toThrow(/1 to 99/);
    await expect(
      t.as(TEACHER, `select public.set_nuggets_wall_name($1, 'swift', 'rhino', 4)`, [kid])
    ).rejects.toThrow(/learner or their parent/);
    await expect(
      t.owner(`update public.learners set wall_animal = null where id = $1`, [kid])
    ).rejects.toThrow(/learners_wall_name_whole/);
  });
});

describe('class boards (NG-31, NG-35, NG-38)', () => {
  it('the teacher sees it; the class only once the teacher chooses so; never another teacher', async () => {
    const { cls, learners } = await classWith(2);
    const [kid] = learners as [string];
    await expect(board(cls, { learner: kid })).rejects.toThrow(/class's teachers/);
    await expect(board(cls, { adult: OTHER_TEACHER })).rejects.toThrow(/class's teachers/);
    expect(await board(cls, { adult: TEACHER })).toHaveLength(1);
    await expect(
      t.as(OTHER_TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls])
    ).rejects.toThrow(/teachers and coaches/);
    await t.as(TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls]);
    expect(await board(cls, { learner: kid })).toHaveLength(1);
  });

  it('under 10 people: no ranks and no one else, only how many take part and your stars', async () => {
    const { cls, learners } = await classWith(9);
    await play(learners);
    await t.as(TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls]);
    expect(await board(cls, { adult: TEACHER })).toEqual([
      {
        place: null,
        adjective: null,
        animal: null,
        number: null,
        stars: null,
        me: false,
        taking_part: 9
      }
    ]);
    expect(await board(cls, { learner: learners[2] as string })).toEqual([
      {
        place: null,
        adjective: 'clever',
        animal: 'rhino',
        number: 3,
        stars: 3,
        me: true,
        taking_part: 9
      }
    ]);
  });

  it('10 or more: the top 10 and your own place, never the bottom', async () => {
    const { cls, learners } = await classWith(12);
    await play(learners);
    await t.as(TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls]);
    const all = await board(cls, { adult: TEACHER });
    expect(all.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(all[0]).toMatchObject({ adjective: 'sunny', number: 12, stars: 12, taking_part: 12 });
    const last = await board(cls, { learner: learners[0] as string });
    expect(last).toHaveLength(11);
    expect(last.at(-1)).toMatchObject({ place: 12, adjective: 'swift', me: true, stars: 1 });
    const top = await board(cls, { learner: learners[11] as string });
    expect(top.filter((r) => r.me)).toEqual([expect.objectContaining({ place: 1 })]);
    expect(top).toHaveLength(10);
  });

  it("a parent's switch takes the child off every board others see; the child still sees their place", async () => {
    const { cls, learners } = await classWith(12);
    await play(learners);
    const top = learners[11] as string;
    await t.as(TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls]);
    await expect(
      asLearner(top, `select public.set_nuggets_wall_hidden($1, true)`, [top])
    ).rejects.toThrow(/parent or guardian/);
    await t.as(PARENT, `select public.set_nuggets_wall_hidden($1, true)`, [top]);
    const seen = await board(cls, { adult: TEACHER });
    expect(seen.some((r) => r.adjective === 'sunny')).toBe(false);
    expect(seen[0]).toMatchObject({ taking_part: 11, stars: 11 });
    expect((await board(cls, { learner: top })).filter((r) => r.me)).toEqual([
      expect.objectContaining({ place: 1, stars: 12 })
    ]);
  });

  it('a learner without a wall name is on no board', async () => {
    const { cls, learners } = await classWith(10);
    await play(learners);
    await asLearner(
      learners[0] as string,
      `select public.set_nuggets_wall_name($1, null, null, null)`,
      [learners[0]]
    );
    expect(await board(cls, { adult: TEACHER })).toEqual([
      expect.objectContaining({ place: null, taking_part: 9 })
    ]);
  });

  it('the nuggets_wall module is checked for the class', async () => {
    const { cls } = await classWith(1);
    await t.owner(`update public.module_switches set is_on = false where module = 'nuggets_wall'`);
    await expect(board(cls, { adult: TEACHER })).rejects.toThrow(/switched off here/);
  });

  it('national boards wait for their legal switch, off', async () => {
    expect(
      await t.owner(`select is_on from public.legal_switches where key = 'nuggets_national_wall'`)
    ).toEqual([{ is_on: false }]);
  });
});

// NG-e2a (migration 0530): the wall page's one call.
interface Mine {
  learner: boolean;
  name: { adjective: string; animal: string; number: number } | null;
  hidden: boolean;
  boards: { class: string; name: string; who: string; staff: boolean }[];
}
const mine = (who: { learner?: string; adult?: string }) =>
  one(
    who.learner
      ? asLearner<{ w: Mine }>(who.learner, `select public.my_nuggets_wall() as w`)
      : t.as<{ w: Mine }>(who.adult as string, `select public.my_nuggets_wall() as w`)
  ).then((r) => r.w);

describe('my_nuggets_wall (NG-e2a)', () => {
  it('gives a learner their wall name and only the boards their teacher opened', async () => {
    const { cls, learners } = await classWith(1);
    const [kid] = learners as [string];
    expect(await mine({ learner: kid })).toEqual({
      learner: true,
      name: null,
      hidden: false,
      boards: []
    });
    await name(kid, 'swift', 'rhino', 42);
    await t.as(TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls]);
    expect(await mine({ learner: kid })).toEqual({
      learner: true,
      name: { adjective: 'swift', animal: 'rhino', number: 42 },
      hidden: false,
      boards: [{ class: cls, name: 'Grade 5A', who: 'class', staff: false }]
    });
    await t.as(PARENT, `select public.set_nuggets_wall_hidden($1, true)`, [kid]);
    expect((await mine({ learner: kid })).hidden).toBe(true);
  });

  it("gives a teacher their classes' boards with who sees them, and another teacher none", async () => {
    const { cls } = await classWith(1);
    expect((await mine({ adult: TEACHER })).boards).toEqual([
      { class: cls, name: 'Grade 5A', who: 'staff', staff: true }
    ]);
    expect((await mine({ adult: OTHER_TEACHER })).boards).toEqual([]);
  });

  it('leaves out boards where the wall of fame is switched off', async () => {
    const { cls, learners } = await classWith(1);
    await t.as(TEACHER, `select public.set_class_nuggets_board($1, 'class')`, [cls]);
    await t.owner(`update public.module_switches set is_on = false where module = 'nuggets_wall'`);
    expect((await mine({ learner: learners[0] as string })).boards).toEqual([]);
    expect((await mine({ adult: TEACHER })).boards).toEqual([]);
  });
});
