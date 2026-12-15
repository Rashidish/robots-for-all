// A solved Try it challenge handed in (machines TI-c2c2, migration 0211).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
let t: TestDb;
let cls: string;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
async function asLearner<T = Record<string, unknown>>(sql: string, who = learner) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const setChallenges = (who: string, list: unknown, c = cls) =>
  t.as(who, `select public.set_class_challenges($1, $2::jsonb)`, [c, JSON.stringify(list)]);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other.teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  );
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 1', 'R-2', 'en') as id`, [
      org
    ])
  ));
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Bee', 1, 'robot', 'en', $2, 'female') as id`,
      [enrol_token, NOTICE]
    )
  ));
});

const handIn = (id: string, challenge: string, who = learner) =>
  asLearner<{ v: number }>(
    `select public.hand_in_challenge('${id}', '${challenge}', now()) as v`,
    who
  );
const ID1 = 'a'.repeat(32);
const ID2 = 'b'.repeat(32);

describe('challenge hand-ins (migration 0211)', () => {
  it('a learner hands in a challenge set for their class; each hand-in is a new version', async () => {
    await setChallenges(TEACHER, [{ challenge: 'gentle_lift', target: 12 }]);
    expect(await handIn(ID1, 'gentle_lift')).toEqual([{ v: 1 }]);
    expect(await handIn(ID1, 'gentle_lift')).toEqual([{ v: 1 }]);
    expect(await handIn(ID2, 'gentle_lift')).toEqual([{ v: 2 }]);
    const [row] = await t.as<{ context: string; context_ref: string; files_expected: number }>(
      TEACHER,
      `select context::text, context_ref, files_expected from public.submissions where id = $1`,
      [ID1]
    );
    expect(row).toEqual({ context: 'challenge', context_ref: 'gentle_lift', files_expected: 1 });
    // Its one file is a small JSON file, like a circuit.
    const ticket = await asLearner<{ t: string }>(
      `select public.begin_upload('${ID1}', 'file', 8, 'application/json', 200, '${'c'.repeat(64)}', '{"source":"editor","description":"Solved"}') as t`
    );
    expect(ticket[0]?.t).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('refuses a challenge not set for the learner, and keeps it out of the library share list', async () => {
    await expect(handIn(ID1, 'big_lift')).rejects.toThrow(/isn.t set for you/);
    await setChallenges(TEACHER, [{ challenge: 'big_lift' }]);
    await handIn(ID1, 'big_lift');
    expect(await asLearner(`select id from public.my_library_handins()`)).toEqual([]);
    await expect(handIn(ID2, 'big_lift', crypto.randomUUID())).rejects.toThrow();
  });
});
