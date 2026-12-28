// Nuggets NG-h1 (migration 0544; docs/specs/nuggets.md NG-7): a class's teachers and coaches make
// Nuggets for their own class; the class's learners play them at once; nobody else sees them.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
let t: TestDb;

async function asLearner<T = Record<string, unknown>>(learner: string, sql: string): Promise<T[]> {
  const claims = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: learner,
    sv: 1
  });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql)).rows;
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

async function school(adult: string, emis: string): Promise<{ cls: string; kid: string }> {
  const { id: org } = await one(
    t.as<{ id: string }>(
      adult,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', $1, null) as id`,
      [emis]
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(adult, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(adult, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  const { id: kid } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Kid', 5, 'robot', 'en', $2, 'female') as id`,
      [enrol_token, NOTICE]
    )
  );
  return { cls, kid };
}

const save = (
  cls: string,
  over: Partial<{
    id: string | null;
    world: string;
    maps: string[];
    short: number;
    title: string;
    tip: string;
  }> = {},
  adult = TEACHER
) =>
  one(
    t.as<{ id: string }>(
      adult,
      `select public.save_class_nugget($1, $2, $3, $4, true, $5, $6, $7) as id`,
      [
        cls,
        over.id ?? null,
        over.world ?? 'box-and-back',
        over.maps ?? ['open-floor'],
        over.short ?? 8,
        over.title ?? 'Into the box and home',
        over.tip ?? 'Count how far the box is before you drive.'
      ]
    )
  ).then((r) => r.id);

const mine = (kid: string) =>
  asLearner<{
    id: string;
    world: string;
    maps: string[];
    short: number;
    title: string;
    tip: string;
  }>(kid, `select id, world, maps, short, title, tip from public.my_class_nuggets()`);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other@example.org',
    [PARENT]: 'parent@example.org'
  });
});

describe('The Nugget builder (NG-h1)', () => {
  it('a teacher makes and changes a Nugget, and the class plays it at once', async () => {
    const { cls, kid } = await school(TEACHER, '500123456');
    const id = await save(cls);
    expect(await mine(kid)).toEqual([
      {
        id,
        world: 'box-and-back',
        maps: ['open-floor'],
        short: 8,
        title: 'Into the box and home',
        tip: 'Count how far the box is before you drive.'
      }
    ]);
    expect(await save(cls, { id, short: 6 })).toBe(id);
    expect((await mine(kid))[0]?.short).toBe(6);
    const rows = await t.as(TEACHER, `select id from public.class_nuggets`);
    expect(rows).toHaveLength(1);
  });

  it('nobody outside the class makes, reads, changes or deletes it', async () => {
    const { cls } = await school(TEACHER, '500123456');
    const other = await school(OTHER_TEACHER, '500654321');
    const id = await save(cls);
    await expect(save(cls, {}, OTHER_TEACHER)).rejects.toThrow(/teachers and coaches/);
    await expect(save(cls, { id }, OTHER_TEACHER)).rejects.toThrow(/teachers and coaches/);
    await expect(save(other.cls, { id }, OTHER_TEACHER)).rejects.toThrow(/no such Nugget/);
    expect(await t.as(OTHER_TEACHER, `select id from public.class_nuggets`)).toEqual([]);
    expect(await mine(other.kid)).toEqual([]);
    await expect(
      t.as(OTHER_TEACHER, `select public.delete_class_nugget($1)`, [id])
    ).rejects.toThrow(/teachers and coaches/);
    await expect(
      t.as(
        TEACHER,
        `insert into public.class_nuggets (class_id, world, short, title, tip) values ($1, 'open-floor', 3, 'Hi there', 'Go on')`,
        [cls]
      )
    ).rejects.toThrow(/permission denied/);
    await t.as(TEACHER, `select public.delete_class_nugget($1)`, [id]);
    expect(await t.as(TEACHER, `select id from public.class_nuggets`)).toEqual([]);
  });

  it('refuses links, email addresses, phone numbers and bad maps in the words a child reads', async () => {
    const { cls } = await school(TEACHER, '500123456');
    for (const tip of [
      'See https://example.org for help',
      'Look at www.example.org',
      'Go to robots.co.za now',
      'Mail me at teacher@example.org',
      'Call 082 555 1234 if stuck',
      'x',
      'A'.repeat(201)
    ])
      await expect(save(cls, { tip }), tip).rejects.toThrow(/no links/);
    await expect(save(cls, { title: 'B'.repeat(61) })).rejects.toThrow(/no links/);
    await expect(save(cls, { maps: ['box-and-back'] })).rejects.toThrow(/two other maps/);
    await expect(save(cls, { maps: ['a', 'b', 'c'] })).rejects.toThrow(/two other maps/);
    await expect(save(cls, { maps: [] })).rejects.toThrow(/two other maps/);
    await expect(save(cls, { maps: ['open-floor', 'open-floor'] })).rejects.toThrow(
      /two other maps/
    );
    await expect(save(cls, { world: 'Box_1' })).rejects.toThrow(/two other maps/);
    await expect(save(cls, { short: 0 })).rejects.toThrow(/short star/);
    // A tip with a number in it is fine: robot.forward(3) and "turn 90 degrees".
    await save(cls, { tip: 'Use robot.forward(3), then turn 90 degrees.' });
  });

  it('at most 30 Nuggets a class', async () => {
    const { cls } = await school(TEACHER, '500123456');
    for (let i = 0; i < 30; i++) await save(cls, { short: i + 1 });
    await expect(save(cls)).rejects.toThrow(/at most 30/);
  });

  it('switched off for the class, or Nuggets off: nothing made and nothing shown', async () => {
    const { cls, kid } = await school(TEACHER, '500123456');
    await save(cls);
    await t.db.exec(
      `update public.module_switches set is_on = false where module = 'nuggets_builder'`
    );
    await expect(save(cls)).rejects.toThrow(/switched off/);
    expect(await mine(kid)).toEqual([]);
    await t.db.exec(
      `update public.module_switches set is_on = true where module = 'nuggets_builder'`
    );
    expect(await mine(kid)).toHaveLength(1);
    await t.db.exec(`update public.module_switches set is_on = false where module = 'nuggets'`);
    expect(await mine(kid)).toEqual([]);
    await expect(save(cls)).rejects.toThrow(/switched off/);
  });

  it('is off by default for families', async () => {
    const rows = await t.db.query<{ kind: string; is_on: boolean }>(
      `select kind, is_on from public.module_kind_defaults where module = 'nuggets_builder' order by kind`
    );
    expect(Object.fromEntries(rows.rows.map((r) => [r.kind, r.is_on]))).toEqual({
      club: true,
      family: false,
      foundation: true,
      none: false,
      organiser: false,
      school: true
    });
  });
});
