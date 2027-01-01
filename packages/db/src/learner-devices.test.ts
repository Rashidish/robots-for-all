// Access and profile AP-c3a (migration 0407): a learner signing in on a new device tells their
// parents (a notice, never an approval); the first device tells nobody; only hashes are kept, at
// most 10 per learner, forgotten after 12 months; service role only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let learner = '';

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const hash = (n: number) => n.toString(16).padStart(64, '0');
const seen = async (n: number) =>
  (
    await one(
      t.service<{ fresh: boolean }>(`select public.learner_device_seen($1, $2) as fresh`, [
        learner,
        hash(n)
      ])
    )
  ).fresh;
const notices = () =>
  t.owner<{ body: string }>(
    `select body from public.parent_messages where user_id = $1 and kind = 'notice'
      and body like '%new phone%' order by created_at`,
    [PARENT]
  );
const devices = () =>
  t.owner<{ n: number }>(
    `select count(*)::int as n from public.learner_devices where learner_id = $1`,
    [learner]
  );

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org', [PARENT]: 'parent@example.org' });
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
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
      `select public.enrol_child($1, 'Thandi R', 4, 'rocket', 'en', '1.0', 'female') as id`,
      [enrol_token]
    )
  ));
});

describe('new-device notices (AP-c3a)', () => {
  it('tells nobody about the first device, then each parent about every new one', async () => {
    expect(await seen(1)).toBe(false);
    expect(await seen(1)).toBe(false);
    expect(await notices()).toEqual([]);
    expect(await seen(2)).toBe(true);
    expect(await notices()).toEqual([
      {
        body:
          'Thandi R signed in to Robots For All on a new phone or computer. ' +
          "If that wasn't them, sign that phone out under Your children, or ask their teacher to " +
          'reset their picture PIN.'
      }
    ]);
    expect(await seen(2)).toBe(false);
    expect((await notices()).length).toBe(1);
  });

  it('keeps at most 10 devices, and forgets one unused for 12 months', async () => {
    for (let n = 1; n <= 12; n++) await seen(n);
    expect(await devices()).toEqual([{ n: 10 }]);
    await t.owner(
      `update public.learner_devices set last_seen_at = now() - interval '13 months'
        where learner_id = $1 and device_hash = $2`,
      [learner, hash(12)]
    );
    expect(await t.service(`select public.forget_old_learner_devices() as n`)).toEqual([{ n: 1 }]);
    expect(await devices()).toEqual([{ n: 9 }]);
  });

  it('refuses a value that is not a hash, and an unknown learner tells nobody', async () => {
    await expect(
      t.service(`select public.learner_device_seen($1, 'abc')`, [learner])
    ).rejects.toThrow(/bad device/);
    expect(
      await t.service(`select public.learner_device_seen(gen_random_uuid(), $1) as fresh`, [
        hash(1)
      ])
    ).toEqual([{ fresh: false }]);
  });

  it('goes with the learner, and is for the service only', async () => {
    await seen(1);
    await expect(
      t.as(PARENT, `select public.learner_device_seen($1, $2)`, [learner, hash(3)])
    ).rejects.toThrow(/permission denied/);
    await expect(t.as(PARENT, `select * from public.learner_devices`)).rejects.toThrow(
      /permission denied/
    );
    await t.owner(`delete from public.learners where id = $1`, [learner]);
    expect(await t.owner(`select count(*)::int as n from public.learner_devices`)).toEqual([
      { n: 0 }
    ]);
  });
});
