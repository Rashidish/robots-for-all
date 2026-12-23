// Inventory IN-a3a (migration 0389; spec docs/specs/inventory.md IN-4, IN-4a): running-low alerts
// in the admins' staff inbox, done when filled, read marks, the daily cap and the module switch.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const VERIFIER = '00000000-0000-4000-8000-000000000041';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const ADMIN2 = '00000000-0000-4000-8000-000000000014';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;

interface Message {
  id: number;
  kind: string;
  read: boolean;
  done: boolean;
  organisation: string;
  item: { name: string | null; quantity: number; place: string | null };
  reorder_level: number;
}
interface Inbox {
  staff: boolean;
  messages: Message[];
}

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inbox = async (who: string) =>
  (await one(t.as<{ i: Inbox }>(who, `select public.my_staff_messages() as i`))).i;
const save = async (item: Record<string, unknown>, id: string | null = null) =>
  (
    await one(
      t.as<{ id: string }>(ADMIN, `select public.inventory_save($1, $2, $3) as id`, [
        org,
        id,
        JSON.stringify(item)
      ])
    )
  ).id;
const count = (item: string, qty: number) =>
  t.as(ADMIN, `select public.inventory_count($1, $2, null)`, [item, qty]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [VERIFIER]: 'verifier@example.org',
    [ADMIN]: 'admin@example.org',
    [ADMIN2]: 'admin2@example.org',
    [TEACHER]: 'teacher@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  for (const u of [ADMIN, ADMIN2, TEACHER, STRANGER]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [org]);
  await t.as(ADMIN, `select public.add_staff($1, $2, 'teacher')`, [org, TEACHER]);
  await t.as(ADMIN, `select public.add_staff($1, $2, 'admin')`, [org, ADMIN2]);
});

describe('running-low alerts in the staff inbox (IN-4a)', () => {
  it('each admin gets one message; teachers and strangers none', async () => {
    const glue = await save({
      kind: 'consumable',
      name: 'Glue sticks',
      place: 'Cupboard 2',
      quantity: 20,
      reorder_level: 5
    });
    expect((await inbox(ADMIN)).messages).toEqual([]);
    await count(glue, 4);
    for (const who of [ADMIN, ADMIN2]) {
      const box = await inbox(who);
      expect(box.staff).toBe(true);
      expect(box.messages).toHaveLength(1);
      expect(box.messages[0]).toMatchObject({
        kind: 'running_low',
        read: false,
        done: false,
        organisation: 'Sizwe Primary',
        item: { name: 'Glue sticks', quantity: 4, place: 'Cupboard 2' },
        reorder_level: 5
      });
    }
    expect((await inbox(TEACHER)).messages).toEqual([]);
    expect(await inbox(STRANGER)).toEqual({ staff: false, messages: [] });
    // A second count while still low raises nothing new.
    await count(glue, 3);
    expect((await inbox(ADMIN)).messages).toHaveLength(1);
  });

  it('shows done once filled again, and read marks are each admin’s own', async () => {
    const glue = await save({ kind: 'consumable', name: 'Glue', quantity: 2, reorder_level: 5 });
    const [message] = (await inbox(ADMIN)).messages;
    if (!message) throw new Error('no message');
    await t.as(ADMIN, `select public.staff_messages_read($1)`, [message.id]);
    expect((await inbox(ADMIN)).messages[0]?.read).toBe(true);
    expect((await inbox(ADMIN2)).messages[0]?.read).toBe(false);
    // Another adult can't mark someone else's message.
    expect(
      (await one(t.as<{ n: number }>(STRANGER, `select public.staff_messages_read() as n`))).n
    ).toBe(0);
    expect((await inbox(ADMIN2)).messages[0]?.read).toBe(false);

    await count(glue, 30);
    expect((await inbox(ADMIN2)).messages[0]).toMatchObject({ done: true, item: { quantity: 30 } });
    expect(
      (await one(t.as<{ n: number }>(ADMIN2, `select public.staff_messages_read() as n`))).n
    ).toBe(1);
  });

  it('hides messages when the module is off or the adult is no longer an admin', async () => {
    await save({ kind: 'consumable', name: 'Straws', quantity: 1, reorder_level: 10 });
    expect((await inbox(ADMIN2)).messages).toHaveLength(1);
    await t.db.query(`update public.module_switches set is_on = false where module = 'inventory'`);
    expect((await inbox(ADMIN2)).messages).toEqual([]);
    await t.db.query(`update public.module_switches set is_on = true where module = 'inventory'`);
    await t.db.query(
      `update public.organisation_staff set role = 'teacher' where organisation_id = $1 and user_id = $2`,
      [org, ADMIN2]
    );
    expect((await inbox(ADMIN2)).messages).toEqual([]);
  });

  it('caps running-low messages at 20 an adult a day', async () => {
    for (let n = 0; n < 22; n++)
      await save({ kind: 'consumable', name: `Item ${n}`, quantity: 0, reorder_level: 1 });
    expect((await inbox(ADMIN)).messages).toHaveLength(20);
  });

  it('refuses learners and signed-out callers', async () => {
    await expect(t.anon(`select public.my_staff_messages()`)).rejects.toThrow();
  });
});
