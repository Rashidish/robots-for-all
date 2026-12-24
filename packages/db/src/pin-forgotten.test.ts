// Access and profile AP-c4 (migration 0414): *I forgot*. The learner's parents (inbox) and
// teachers (staff inbox) each get one notice with a one-tap Reset, at most once a day per learner;
// the ask closes when an adult resets the PIN or the learner remembers it.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let learner = '';

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const forgot = async () =>
  (
    await one(
      t.service<{ told: boolean }>(`select public.forgot_learner_pin($1) as told`, [learner])
    )
  ).told;
const setPin = () => t.owner(`update public.learners set pin_hash = 'x' where id = $1`, [learner]);
const pinHash = async () =>
  (
    await one(
      t.owner<{ pin_hash: string | null }>(`select pin_hash from public.learners where id = $1`, [
        learner
      ])
    )
  ).pin_hash;
interface ParentRow {
  kind: string;
  nickname: string;
  pin_ask: string | null;
}
const parentInbox = () =>
  t
    .as<ParentRow>(PARENT, `select kind::text, nickname, pin_ask from public.my_parent_messages()`)
    .then((rows) => rows.filter((r) => r.kind === 'pin_forgotten'));
interface StaffBox {
  staff: boolean;
  messages: {
    kind: string;
    nickname?: string;
    class?: string;
    pin_ask?: number | null;
    done: boolean;
  }[];
}
const staffInbox = async () =>
  (await one(t.as<{ box: StaffBox }>(TEACHER, `select public.my_staff_messages() as box`))).box;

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

describe('I forgot (AP-c4)', () => {
  it('nothing to reset before the learner has chosen a PIN', async () => {
    expect(await forgot()).toBe(false);
    expect(await parentInbox()).toEqual([]);
  });

  it('tells each parent and teacher once, naming only the nickname, with a Reset', async () => {
    await setPin();
    expect(await forgot()).toBe(true);
    expect(await forgot()).toBe(false); // the same day: nothing more
    const parent = await parentInbox();
    expect(parent).toHaveLength(1);
    expect(parent[0]?.nickname).toBe('Thandi R');
    expect(parent[0]?.pin_ask).not.toBeNull();
    const box = await staffInbox();
    expect(box.staff).toBe(true);
    const notes = box.messages.filter((m) => m.kind === 'pin_forgotten');
    expect(notes).toEqual([
      expect.objectContaining({ nickname: 'Thandi R', class: 'Grade 4B', done: false })
    ]);
    expect(notes[0]?.pin_ask).toBe(Number(parent[0]?.pin_ask));
  });

  it('one tap resets the PIN and closes the ask for everyone; a second tap does nothing', async () => {
    await setPin();
    await forgot();
    const ask = (await parentInbox())[0]?.pin_ask;
    expect(
      await one(t.as<{ ok: boolean }>(TEACHER, `select public.reset_pin_for_ask($1) as ok`, [ask]))
    ).toEqual({ ok: true });
    expect(await pinHash()).toBeNull();
    expect((await parentInbox())[0]?.pin_ask).toBeNull();
    expect((await staffInbox()).messages.find((m) => m.kind === 'pin_forgotten')?.done).toBe(true);
    // The learner chooses new pictures; the parent's late tap must not wipe them.
    await setPin();
    expect(
      await one(t.as<{ ok: boolean }>(PARENT, `select public.reset_pin_for_ask($1) as ok`, [ask]))
    ).toEqual({ ok: false });
    expect(await pinHash()).toBe('x');
  });

  it('only the learner’s parents and teachers may reset', async () => {
    await setPin();
    await forgot();
    const ask = (await parentInbox())[0]?.pin_ask;
    await expect(t.as(STRANGER, `select public.reset_pin_for_ask($1)`, [ask])).rejects.toThrow(
      /only the learner/
    );
    await expect(t.as(PARENT, `select public.forgot_learner_pin($1)`, [learner])).rejects.toThrow(
      /permission denied/
    );
    await expect(t.as(PARENT, `select * from public.pin_reset_asks`)).rejects.toThrow(
      /permission denied/
    );
  });

  it('remembering the PIN closes the ask; a reset from the class list does too', async () => {
    await setPin();
    await forgot();
    await t.service(`select public.record_pin_attempt($1, true)`, [learner]);
    expect((await parentInbox())[0]?.pin_ask).toBeNull();
    // A new ask after a day.
    await t.owner(`update public.pin_reset_asks set asked_at = now() - interval '25 hours'`);
    expect(await forgot()).toBe(true);
    expect((await parentInbox()).filter((m) => m.pin_ask !== null)).toHaveLength(1);
    await t.as(TEACHER, `select public.reset_learner_pin($1)`, [learner]);
    expect((await parentInbox()).filter((m) => m.pin_ask !== null)).toHaveLength(0);
  });
});
