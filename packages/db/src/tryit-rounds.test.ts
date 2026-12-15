// A Try it challenge as a competition round (machines TI-c2d1, migration 0212): the organiser
// chooses the challenge and one target while it is a draft; it can't open without them; entrants
// read them; entries are recorded by the competition service like any other.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const MOD = '00000000-0000-4000-8000-000000000002';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const OTHER_LEAD = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000014';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let school: string;
let otherSchool: string;
let klass: string;
let otherClass: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

async function org(lead: string, name: string, emis: string) {
  await t.as(lead, `select public.touch_adult()`);
  const { id } = await one(
    t.as<{ id: string }>(
      lead,
      `select public.register_organisation('school', $1, 'Gauteng', $2, null) as id`,
      [name, emis]
    )
  );
  return id;
}
const classIn = async (user: string, organisation: string, name: string) =>
  (
    await one(
      t.as<{ id: string }>(user, `select public.create_class($1, $2, '5-6', 'en') as id`, [
        organisation,
        name
      ])
    )
  ).id;

const save = (
  user: string,
  o: {
    id?: string | null;
    org?: string | null;
    cls?: string | null;
    name?: string;
    description?: string | null;
    entry?: string;
    visibility?: string;
    format?: string;
    world?: string | null;
  } = {}
) =>
  one(
    t.as<{ id: string }>(
      user,
      `select public.save_competition($1, $2, $3, $4, $5, $6::public.competition_format, $7,
         array['4-6'], $8::timestamptz, $9::timestamptz, 1, 3, $10,
         $11::public.competition_visibility) as id`,
      [
        o.id ?? null,
        o.org === undefined ? school : o.org,
        o.cls ?? null,
        o.name ?? 'Maze Cup',
        o.description ?? 'A maze race for Grade 5 and 6.',
        o.format ?? 'sim_challenge',
        o.world === undefined ? 'rhino-patrol' : o.world,
        inDays(-1),
        inDays(10),
        o.entry ?? 'own',
        o.visibility ?? 'entrants'
      ]
    )
  ).then((r) => r.id);

/** As a learner session (ADR-0013 claims). */
async function asLearner<T>(learner: string, sql: string): Promise<T[]> {
  const claims = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: learner,
    sv: 1
  });
  await t.owner(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.owner('set role authenticated');
  try {
    return await t.owner<T>(sql);
  } finally {
    await t.owner('reset role');
    await t.owner(`select set_config('request.jwt.claims', '', false)`);
  }
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [MOD]: 'mod@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [OTHER_LEAD]: 'other@example.org',
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'moderator')`, [MOD]);
  school = await org(LEAD, 'Sunrise Primary', '700111222');
  otherSchool = await org(OTHER_LEAD, 'Hilltop Primary', '700333444');
  for (const u of [TEACHER, STRANGER, PARENT]) await t.as(u, `select public.touch_adult()`);
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  klass = await classIn(TEACHER, school, 'Grade 5A');
  otherClass = await classIn(OTHER_LEAD, otherSchool, 'Grade 6B');
});

async function learnerIn(cls: string, nickname: string) {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5) returning id`,
      [nickname]
    )
  );
  await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
    cls,
    id
  ]);
  return id;
}

describe('Try it rounds (migration 0212)', () => {
  let comp: string;
  let zee: string;
  beforeEach(async () => {
    comp = await save(LEAD, { name: 'Cam Cup', format: 'tryit_round', world: null });
    zee = await learnerIn(klass, 'Zee');
  });

  it('can’t open until the challenge and target are chosen; only a draft changes', async () => {
    await expect(
      t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp])
    ).rejects.toThrow(/choose the Try it challenge/);
    await expect(
      t.as(STRANGER, `select public.set_competition_challenge($1, 'gentle_lift', 12)`, [comp])
    ).rejects.toThrow(/don't organise/);
    await t.as(LEAD, `select public.set_competition_challenge($1, 'gentle_lift', 12)`, [comp]);
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    await expect(
      t.as(LEAD, `select public.set_competition_challenge($1, 'big_lift', 30)`, [comp])
    ).rejects.toThrow(/only a draft/);
  });

  it('entrants read the challenge; the service records an entry on the challenge as its course', async () => {
    await t.as(LEAD, `select public.set_competition_challenge($1, 'gentle_lift', 12)`, [comp]);
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    expect(
      await asLearner<{ challenge_id: string; target: number }>(
        zee,
        `select challenge_id, target::float8 as target from public.competition_challenge('${comp}')`
      )
    ).toEqual([{ challenge_id: 'gentle_lift', target: 12 }]);
    const away = await learnerIn(otherClass, 'Away');
    expect(await asLearner(away, `select * from public.competition_challenge('${comp}')`)).toEqual(
      []
    );
    const k = await one(
      asLearner<{ ticket: string; format: string; world_id: string | null }>(
        zee,
        `select * from public.start_competition_entry('${comp}', now())`
      )
    );
    expect(k).toMatchObject({ format: 'tryit_round', world_id: null });
    const r = await one(
      t.service<{ entry: string; attempts: number }>(
        `select * from public.record_competition_entry($1, 'gentle-lift', 'abc123', '{}', 'done',
           4000, 90, 0, 0, '{"tryit":true}'::jsonb)`,
        [k.ticket]
      )
    );
    expect(r.attempts).toBe(1);
  });

  it('a challenge belongs only to a Try it round', async () => {
    const maze = await save(LEAD, { name: 'Maze Cup' });
    await expect(
      t.as(LEAD, `select public.set_competition_challenge($1, 'gentle_lift', 12)`, [maze])
    ).rejects.toThrow(/only a Try it round/);
  });

  it('lists the rounds a learner may enter and names each round’s challenge (0213)', async () => {
    await t.as(LEAD, `select public.set_competition_challenge($1, 'gentle_lift', 12)`, [comp]);
    // A draft round is not listed, and its challenge shows only to its organiser.
    expect(await asLearner(zee, `select * from public.tryit_rounds_to_enter()`)).toEqual([]);
    expect(
      await t.as(STRANGER, `select * from public.tryit_round_challenges(array['${comp}']::uuid[])`)
    ).toEqual([]);
    expect(
      await t.as<{ challenge_id: string }>(
        LEAD,
        `select challenge_id from public.tryit_round_challenges(array['${comp}']::uuid[])`
      )
    ).toEqual([{ challenge_id: 'gentle_lift' }]);
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    expect(
      await asLearner<{ id: string; challenge_id: string; target: number; attempts: number }>(
        zee,
        `select id, challenge_id, target::float8 as target, attempts
           from public.tryit_rounds_to_enter()`
      )
    ).toEqual([{ id: comp, challenge_id: 'gentle_lift', target: 12, attempts: 0 }]);
    const away = await learnerIn(otherClass, 'Away');
    expect(await asLearner(away, `select * from public.tryit_rounds_to_enter()`)).toEqual([]);
    // Other formats never show in the Try it list.
    const maze = await save(LEAD, { name: 'Maze Cup' });
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [maze]);
    expect(
      (await asLearner<{ id: string }>(zee, `select id from public.tryit_rounds_to_enter()`)).map(
        (r) => r.id
      )
    ).toEqual([comp]);
  });
});
