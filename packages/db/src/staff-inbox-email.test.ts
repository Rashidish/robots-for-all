// Inventory IN-a3b (migration 0391; spec docs/specs/inventory.md IN-4a): staff notices by email,
// by opt-in per kind: only ticked adults, only open alerts still in the inbox, 5 a day, sent once.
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

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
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

interface Due {
  id: number;
  email: string;
  organisation: string;
  name: string | null;
  place: string | null;
  quantity: number;
  reorder_level: number;
}
const due = () => t.service<Due>(`select * from public.staff_mail_due()`);
const optIn = (who: string, on: boolean) =>
  t.as(who, `select public.set_staff_notice_email('running_low', $1)`, [on]);
const choices = async (who: string) =>
  (
    await one(
      t.as<{ c: { running_low: boolean } }>(who, `select public.my_staff_notice_email() as c`)
    )
  ).c;

describe('staff notices by email (IN-4a)', () => {
  it('emails only admins who ticked it, once', async () => {
    expect(await choices(ADMIN)).toEqual({ running_low: false });
    await optIn(ADMIN, true);
    expect(await choices(ADMIN)).toEqual({ running_low: true });
    await save({
      kind: 'consumable',
      name: 'Glue sticks',
      place: 'Cupboard 2',
      quantity: 2,
      reorder_level: 5
    });
    const rows = await due();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      email: 'admin@example.org',
      organisation: 'Sizwe Primary',
      name: 'Glue sticks',
      place: 'Cupboard 2',
      quantity: 2,
      reorder_level: 5
    });
    await t.service(`select public.staff_mail_sent($1)`, [rows[0]?.id]);
    expect(await due()).toEqual([]);
  });

  it('stops when unticked, filled again, the module is off or the admin role is gone', async () => {
    await optIn(ADMIN, true);
    const glue = await save({ kind: 'consumable', name: 'Glue', quantity: 1, reorder_level: 5 });
    expect(await due()).toHaveLength(1);
    await optIn(ADMIN, false);
    expect(await due()).toEqual([]);
    await optIn(ADMIN, true);
    await t.db.query(`update public.module_switches set is_on = false where module = 'inventory'`);
    expect(await due()).toEqual([]);
    await t.db.query(`update public.module_switches set is_on = true where module = 'inventory'`);
    await t.as(ADMIN, `select public.inventory_count($1, 30, null)`, [glue]);
    expect(await due()).toEqual([]);

    await optIn(ADMIN2, true);
    await save({ kind: 'consumable', name: 'Straws', quantity: 0, reorder_level: 5 });
    expect((await due()).map((d) => d.email).sort()).toEqual([
      'admin2@example.org',
      'admin@example.org'
    ]);
    await t.db.query(
      `update public.organisation_staff set role = 'teacher' where organisation_id = $1 and user_id = $2`,
      [org, ADMIN2]
    );
    expect((await due()).map((d) => d.email)).toEqual(['admin@example.org']);
  });

  it('caps email at 5 an adult a day, counting those sent', async () => {
    await optIn(ADMIN, true);
    for (let n = 0; n < 8; n++)
      await save({ kind: 'consumable', name: `Item ${n}`, quantity: 0, reorder_level: 1 });
    const first = await due();
    expect(first).toHaveLength(5);
    for (const d of first.slice(0, 3)) await t.service(`select public.staff_mail_sent($1)`, [d.id]);
    expect(await due()).toHaveLength(2);
  });

  it('skips messages older than two days', async () => {
    await optIn(ADMIN, true);
    await save({ kind: 'consumable', name: 'Old', quantity: 0, reorder_level: 1 });
    await t.db.query(`update public.staff_messages set at = now() - interval '3 days'`);
    expect(await due()).toEqual([]);
  });

  it('refuses adults who are staff of nothing, unknown kinds, and other callers', async () => {
    await expect(optIn(STRANGER, true)).rejects.toThrow(/only staff/);
    await expect(optIn(STRANGER, false)).resolves.toBeDefined();
    await expect(
      t.as(ADMIN, `select public.set_staff_notice_email('gossip', true)`)
    ).rejects.toThrow(/unknown kind/);
    await expect(t.anon(`select public.my_staff_notice_email()`)).rejects.toThrow();
    await expect(t.as(ADMIN, `select * from public.staff_mail_due()`)).rejects.toThrow();
    await expect(t.as(ADMIN, `select public.staff_mail_sent(1)`)).rejects.toThrow();
  });
});
