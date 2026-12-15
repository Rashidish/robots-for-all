// Try it challenge stars (migration 0208; machines spec TI-14): a learner keeps their best stars
// per challenge; stars never go down; only the learner writes them, with consent; the parent and
// the class's teachers can read them, strangers cannot.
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

async function enrolled(): Promise<string> {
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 7A', '7-9', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  const { id } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Rocket', 7, 'robot', 'en', $2, 'female') as id`,
      [enrol_token, NOTICE]
    )
  );
  return id;
}

const keep = (learner: string, challenge: string, stars: number) =>
  one(
    asLearner<{ kept: number }>(
      learner,
      `select public.record_challenge_stars($1, $2, now()) as kept`,
      [challenge, stars]
    )
  ).then((r) => r.kept);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other.teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [TEACHER, OTHER_TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
});

describe('challenge stars', () => {
  it('keeps the best stars; a worse go never takes stars away', async () => {
    const rocket = await enrolled();
    expect(await keep(rocket, 'gentle_lift', 2)).toBe(2);
    expect(await keep(rocket, 'gentle_lift', 1)).toBe(2);
    expect(await keep(rocket, 'gentle_lift', 3)).toBe(3);
    const rows = await asLearner<{ challenge_id: string; stars: number }>(
      rocket,
      `select challenge_id, stars from public.challenge_stars`
    );
    expect(rows).toEqual([{ challenge_id: 'gentle_lift', stars: 3 }]);
  });

  it('refuses bad stars and challenge ids', async () => {
    const rocket = await enrolled();
    await expect(keep(rocket, 'gentle_lift', 4)).rejects.toThrow(/1, 2 or 3/);
    await expect(keep(rocket, 'Gentle Lift', 2)).rejects.toThrow(/check constraint/);
  });

  it('only a learner writes, never directly', async () => {
    const rocket = await enrolled();
    await expect(
      t.as(PARENT, `select public.record_challenge_stars('gentle_lift', 3, now())`)
    ).rejects.toThrow(/signed-in learner/);
    await expect(
      asLearner(
        rocket,
        `insert into public.challenge_stars (learner_id, challenge_id, stars, solved_at)
         values ($1, 'gentle_lift', 3, now())`,
        [rocket]
      )
    ).rejects.toThrow(/permission denied/);
  });

  it('the parent and the class teacher see them; another teacher does not', async () => {
    const rocket = await enrolled();
    await keep(rocket, 'gentle_lift', 2);
    expect(await t.as(PARENT, `select stars from public.challenge_stars`)).toEqual([{ stars: 2 }]);
    expect(await t.as(TEACHER, `select stars from public.challenge_stars`)).toEqual([{ stars: 2 }]);
    expect(await t.as(OTHER_TEACHER, `select stars from public.challenge_stars`)).toEqual([]);
  });

  it('withdrawing consent removes them', async () => {
    const rocket = await enrolled();
    await keep(rocket, 'gentle_lift', 2);
    await t.as(PARENT, `select public.withdraw_consent($1, 'record')`, [rocket]);
    expect(await t.owner(`select 1 from public.challenge_stars`)).toEqual([]);
  });

  it('the certificate service reads solved challenges for badges (migration 0209)', async () => {
    const rocket = await enrolled();
    await keep(rocket, 'gentle_lift', 1);
    await keep(rocket, 'big_lift', 3);
    const solved = await t.service<{ challenge_id: string }>(
      `select challenge_id from public.badge_challenges($1) order by 1`,
      [rocket]
    );
    expect(solved.map((r) => r.challenge_id)).toEqual(['big_lift', 'gentle_lift']);
    expect(await t.service(`select * from public.learners_with_new_records('1 day')`)).toEqual([
      { learner_id: rocket }
    ]);
    await expect(
      t.as(TEACHER, `select * from public.badge_challenges($1)`, [rocket])
    ).rejects.toThrow(/permission denied/);
  });
});
