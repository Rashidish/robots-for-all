// Junior stories step 4 (migration 0032): the parent's consent for cartoon-voice lines.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const OTHER_PARENT = '00000000-0000-4000-8000-000000000022';
const NOTICE = '1.0';
let t: TestDb;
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
const mine = async () =>
  (await one(asLearner<{ ok: boolean }>(`select public.my_voices() as ok`))).ok;
const set = (who: string, on: boolean, notice: string | null = NOTICE) =>
  t.as(who, `select public.set_voices_consent($1, $2, $3)`, [learner, on, notice]);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [OTHER_PARENT]: 'other.parent@example.org'
  });
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 1', 'R-2', 'en') as id`, [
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
      `select public.enrol_child($1, 'Bee', 1, 'robot', 'en', $2, 'female') as id`,
      [enrol_token, NOTICE]
    )
  ));
});

describe('story voices consent (migration 0032)', () => {
  it('is off until the parent turns it on, and can be turned off again', async () => {
    expect(await mine()).toBe(false);
    await set(PARENT, true);
    await set(PARENT, true);
    expect(await mine()).toBe(true);
    expect(
      await t.as(PARENT, `select learner_id, voices_on from public.my_children_voices()`)
    ).toEqual([{ learner_id: learner, voices_on: true }]);
    const rows = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.consents where control::text = 'voices'`
    );
    expect(rows[0]?.n).toBe(1);
    await set(PARENT, false);
    expect(await mine()).toBe(false);
  });

  it('only the child’s parent can change it, with a notice version', async () => {
    await expect(set(OTHER_PARENT, true)).rejects.toThrow(/parent or guardian/);
    await expect(set(TEACHER, true)).rejects.toThrow(/parent or guardian/);
    await expect(set(PARENT, true, null)).rejects.toThrow(/notice version/);
    expect(await mine()).toBe(false);
  });

  it('another learner, an adult or no one signed in gets false', async () => {
    await set(PARENT, true);
    expect(
      (
        await one(
          asLearner<{ ok: boolean }>(`select public.my_voices() as ok`, crypto.randomUUID())
        )
      ).ok
    ).toBe(false);
    expect(await t.as(PARENT, `select public.my_voices() as ok`)).toEqual([{ ok: false }]);
    await expect(t.as(PARENT, `select public.has_voices_consent($1)`, [learner])).rejects.toThrow(
      /permission denied/
    );
  });
});
