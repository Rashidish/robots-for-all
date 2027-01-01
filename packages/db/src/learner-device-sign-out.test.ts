// Access and profile AP-d1 (migration 0579, AP-14): a parent or teacher signs one lost device out in
// one tap; sessions from that device made before then are refused, a new sign-in there works.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000022';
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
/** current_learner() as a session made at `iat` (seconds) on device `dv`. */
async function sessionSees(claims: Record<string, unknown>) {
  const jwt = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: learner,
    sv: 1,
    ...claims
  });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [jwt]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<{ id: string | null }>(`select public.current_learner() as id`))
      .rows[0]?.id;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const list = (who: string) =>
  t.as<{ device: number; signed_out: boolean }>(
    who,
    `select device, signed_out from public.learner_device_list($1)`,
    [learner]
  );
const now = () => Math.floor(Date.now() / 1000);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  for (const u of [TEACHER, PARENT, STRANGER]) await t.as(u, `select public.touch_adult()`);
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

describe('signing one device out (AP-d1)', () => {
  it('ends sessions from that device only, and a new sign-in there works', async () => {
    await seen(1);
    await seen(2);
    const before = now() - 60;
    expect(await sessionSees({ dv: hash(1), iat: before })).toBe(learner);
    expect(await sessionSees({ dv: hash(2), iat: before })).toBe(learner);
    const [newest, oldest] = await list(PARENT);
    expect(newest?.signed_out).toBe(false);
    if (!oldest) throw new Error('no device');
    await t.as(PARENT, `select public.sign_out_learner_device($1, $2)`, [learner, oldest.device]);
    expect(await sessionSees({ dv: hash(1), iat: before })).toBeNull();
    expect(await sessionSees({ dv: hash(2), iat: before })).toBe(learner);
    // A session without a device, from an older page or "Learn as", is left as it was.
    expect(await sessionSees({ iat: before })).toBe(learner);
    expect((await list(TEACHER)).find((d) => d.device === oldest.device)?.signed_out).toBe(true);
    // Signing in there again: the new session is newer than the sign-out, and the list says so.
    await seen(1);
    expect(await sessionSees({ dv: hash(1), iat: now() + 2 })).toBe(learner);
    expect((await list(PARENT)).every((d) => !d.signed_out)).toBe(true);
  });

  it('refuses a session from a device the learner no longer has', async () => {
    await seen(1);
    expect(await sessionSees({ dv: hash(7), iat: now() })).toBeNull();
    await t.owner(`delete from public.learner_devices where learner_id = $1`, [learner]);
    expect(await sessionSees({ dv: hash(1), iat: now() })).toBeNull();
  });

  it("is for the learner's parents, teachers and coaches only, and never shows the hash", async () => {
    await seen(1);
    const rows = await t.as<Record<string, unknown>>(
      PARENT,
      `select * from public.learner_device_list($1)`,
      [learner]
    );
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      'device',
      'first_seen_on',
      'last_seen_on',
      'signed_out'
    ]);
    expect(JSON.stringify(rows)).not.toContain(hash(1));
    const [d] = await list(PARENT);
    await expect(list(STRANGER)).rejects.toThrow(/only the learner/);
    await expect(
      t.as(STRANGER, `select public.sign_out_learner_device($1, $2)`, [learner, d?.device])
    ).rejects.toThrow(/only the learner/);
    await expect(
      t.as(TEACHER, `select public.sign_out_learner_device($1, $2)`, [learner, 999999])
    ).rejects.toThrow(/no such device/);
    await t.as(TEACHER, `select public.sign_out_learner_device($1, $2)`, [learner, d?.device]);
    expect(
      await t.owner(`select signed_out_by from public.learner_devices where learner_id = $1`, [
        learner
      ])
    ).toEqual([{ signed_out_by: TEACHER }]);
  });
});
