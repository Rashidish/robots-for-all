// Inventory IN-a1 (migration 0243; spec docs/specs/inventory.md IN-1, IN-3, IN-4, IN-10, IN-11,
// IN-13, IN-14): who sees and changes what, kits and their parts, running-low alerts, offline
// counts keeping the lower quantity, stock takes, the module switch and the log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const VERIFIER = '00000000-0000-4000-8000-000000000041';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const TEACHER2 = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const LEARNER = '00000000-0000-4000-8000-000000000051';
let t: TestDb;
let org: string;
let cls: string;
let cls2: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
async function asLearner(sql: string, params: unknown[] = []) {
  const claims = JSON.stringify({
    role: 'authenticated',
    sub: LEARNER,
    kind: 'learner',
    learner_id: LEARNER,
    sv: 1
  });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

interface Item {
  id: string;
  kind: string;
  part: string | null;
  name: string | null;
  quantity: number;
  flagged: boolean;
  may_change: boolean;
  class_id: string | null;
  kit_parts: { part: string; expected: number; missing: number }[];
}
interface List {
  admin: boolean;
  items: Item[];
  alerts: { item_id: string; quantity: number }[];
  stocktake: { counted: number; finished_at: string | null } | null;
}

const save = async (who: string, item: Record<string, unknown>, id: string | null = null) =>
  (
    await one(
      t.as<{ id: string }>(who, `select public.inventory_save($1, $2, $3) as id`, [
        org,
        id,
        JSON.stringify(item)
      ])
    )
  ).id;
const list = async (who: string) =>
  (await one(t.as<{ l: List }>(who, `select public.inventory_list($1) as l`, [org]))).l;
const count = async (who: string, item: string, qty: number, seen: string | null = null) =>
  (
    await one(
      t.as<{ r: { quantity: number; flagged: boolean } }>(
        who,
        `select public.inventory_count($1, $2, $3) as r`,
        [item, qty, seen]
      )
    )
  ).r;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [VERIFIER]: 'verifier@example.org',
    [ADMIN]: 'admin@example.org',
    [TEACHER]: 'teacher@example.org',
    [TEACHER2]: 'teacher2@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  for (const u of [ADMIN, TEACHER, TEACHER2, STRANGER])
    await t.as(u, `select public.touch_adult()`);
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
  await t.as(ADMIN, `select public.add_staff($1, $2, 'teacher')`, [org, TEACHER2]);
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
      org
    ])
  ));
  ({ id: cls2 } = await one(
    t.as<{ id: string }>(TEACHER2, `select public.create_class($1, 'Grade 6', '5-6', 'en') as id`, [
      org
    ])
  ));
});

describe('who sees and changes the inventory (IN-1)', () => {
  it('admins change everything; teachers their own classes’ items and see the shared ones', async () => {
    const shared = await save(ADMIN, { kind: 'part', part: 'dc-motor', quantity: 12 });
    const mine = await save(TEACHER, {
      kind: 'consumable',
      name: 'Glue sticks',
      class_id: cls,
      quantity: 30
    });
    const theirs = await save(TEACHER2, { kind: 'part', name: 'Straws', class_id: cls2 });

    const admin = await list(ADMIN);
    expect(admin.admin).toBe(true);
    expect(admin.items.map((i) => i.id).sort()).toEqual([shared, mine, theirs].sort());
    expect(admin.items.every((i) => i.may_change)).toBe(true);

    const teacher = await list(TEACHER);
    expect(teacher.admin).toBe(false);
    expect(Object.fromEntries(teacher.items.map((i) => [i.id, i.may_change]))).toEqual({
      [shared]: false,
      [mine]: true
    });

    // A teacher can't change a shared item, another class's item, or move one into the shared list.
    await expect(
      save(TEACHER, { kind: 'part', part: 'dc-motor', quantity: 1 }, shared)
    ).rejects.toThrow(/admins/);
    await expect(
      save(TEACHER, { kind: 'part', name: 'Straws', class_id: cls2 }, theirs)
    ).rejects.toThrow(/admins/);
    await expect(save(TEACHER, { kind: 'part', name: 'Glue' })).rejects.toThrow(/admins/);
    await expect(count(TEACHER, theirs, 1)).rejects.toThrow(/not found/);
    await expect(t.as(TEACHER, `select public.inventory_remove($1)`, [mine])).rejects.toThrow(
      /admins/
    );
    await t.as(ADMIN, `select public.inventory_remove($1)`, [mine]);
    expect((await list(ADMIN)).items).toHaveLength(2);
  });

  it('a stranger and a learner get nothing', async () => {
    const id = await save(ADMIN, { kind: 'part', part: 'dc-motor', quantity: 12 });
    await expect(list(STRANGER)).rejects.toThrow(/not found/);
    await expect(count(STRANGER, id, 1)).rejects.toThrow(/not found/);
    await expect(asLearner(`select public.inventory_list($1)`, [org])).rejects.toThrow(/adult/);
    await expect(asLearner(`select public.inventory_count($1, 1, null)`, [id])).rejects.toThrow(
      /adult/
    );
    // Nobody reads the tables directly.
    await expect(t.as(ADMIN, `select * from public.inventory_items`)).rejects.toThrow(
      /permission denied/
    );
  });
});

describe('kits, consumables and counts (IN-3, IN-4, IN-10, IN-11)', () => {
  it('a kit lists its parts and which are missing; only a kit has parts', async () => {
    const kit = await save(ADMIN, {
      kind: 'kit',
      name: 'Sakha kit',
      quantity: 20,
      source: 'sponsored',
      place: 'Lab cupboard',
      kit_parts: [
        { part: 'dc-motor', expected: 1, missing: 2 },
        { part: 'battery-holder-aa-2', expected: 1 }
      ]
    });
    const [item] = (await list(ADMIN)).items;
    expect(item?.id).toBe(kit);
    expect(item?.kit_parts).toEqual([
      { part: 'battery-holder-aa-2', expected: 1, missing: 0 },
      { part: 'dc-motor', expected: 1, missing: 2 }
    ]);
    await expect(
      save(ADMIN, { kind: 'part', name: 'x', kit_parts: [{ part: 'dc-motor', expected: 1 }] })
    ).rejects.toThrow(/only a kit/);
    await expect(save(ADMIN, { kind: 'part', name: 'x', reorder_level: 3 })).rejects.toThrow();
  });

  it('a consumable at its reorder level raises one alert until it is filled again', async () => {
    const glue = await save(ADMIN, {
      kind: 'consumable',
      name: 'Glue sticks',
      quantity: 10,
      reorder_level: 5
    });
    expect((await list(ADMIN)).alerts).toEqual([]);
    await count(ADMIN, glue, 5);
    await count(ADMIN, glue, 3);
    let alerts = (await list(ADMIN)).alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ item_id: glue, quantity: 5 });
    // Filled again, then low again: a second alert.
    await count(ADMIN, glue, 40);
    expect((await list(ADMIN)).alerts).toEqual([]);
    await count(ADMIN, glue, 2);
    alerts = (await list(ADMIN)).alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.quantity).toBe(2);
  });

  it('the alerts sub-switch stops new alerts', async () => {
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('inventory.consumable_alerts', 'platform', false, 'Alerts paused for testing')`
    );
    const glue = await save(ADMIN, {
      kind: 'consumable',
      name: 'Glue',
      quantity: 1,
      reorder_level: 5
    });
    await count(ADMIN, glue, 0);
    expect((await list(ADMIN)).alerts).toEqual([]);
  });

  it('a count made offline keeps the lower quantity and flags it when the item changed since', async () => {
    const straws = await save(TEACHER, {
      kind: 'part',
      name: 'Straws',
      class_id: cls,
      quantity: 50
    });
    const { at: seen } = await one(
      t.owner<{ at: string }>(`select (now() - interval '1 minute')::text as at`)
    );
    // Up to date: the count is taken as it is.
    expect(await count(TEACHER, straws, 60, null)).toEqual({ quantity: 60, flagged: false });
    // The phone last saw it a minute ago; it changed since: keep the lower and flag it.
    expect(await count(TEACHER, straws, 80, seen)).toEqual({ quantity: 60, flagged: true });
    await t.as(TEACHER, `select public.inventory_clear_flag($1)`, [straws]);
    const [item] = (await list(TEACHER)).items;
    expect(item).toMatchObject({ quantity: 60, flagged: false });
  });

  it('a stock take is dated and counts the items counted in it', async () => {
    const a = await save(ADMIN, { kind: 'part', part: 'dc-motor', quantity: 12 });
    const b = await save(ADMIN, { kind: 'part', name: 'Straws', quantity: 50 });
    const { id } = await one(
      t.as<{ id: string }>(ADMIN, `select public.inventory_stocktake_start($1) as id`, [org])
    );
    await t.as(ADMIN, `select public.inventory_count($1, 11, null, $2)`, [a, id]);
    await t.as(ADMIN, `select public.inventory_count($1, 10, null, $2)`, [a, id]);
    await t.as(ADMIN, `select public.inventory_count($1, 48, null, $2)`, [b, id]);
    const { n } = await one(
      t.as<{ n: number }>(ADMIN, `select public.inventory_stocktake_finish($1) as n`, [id])
    );
    expect(n).toBe(2);
    expect((await list(ADMIN)).stocktake).toMatchObject({ counted: 2 });
    // A teacher counts only their own class, not the shared items.
    await expect(
      t.as(TEACHER, `select public.inventory_stocktake_start($1)`, [org])
    ).rejects.toThrow(/admins/);
    await t.as(TEACHER, `select public.inventory_stocktake_start($1, $2)`, [org, cls]);
  });
});

describe('switches and the log (IN-13, IN-14)', () => {
  it('switching the module off refuses every call and keeps the data', async () => {
    const id = await save(ADMIN, { kind: 'part', part: 'dc-motor', quantity: 12 });
    await t.owner(`update public.module_switches set is_on = false where module = 'inventory'`);
    await expect(list(ADMIN)).rejects.toThrow(/switched off/);
    await expect(count(ADMIN, id, 3)).rejects.toThrow(/switched off/);
    await t.owner(`update public.module_switches set is_on = true where module = 'inventory'`);
    expect((await list(ADMIN)).items[0]).toMatchObject({ id, quantity: 12 });
  });

  it('every change is in the organisation’s log, for its admins', async () => {
    const id = await save(TEACHER, { kind: 'part', name: 'Straws', class_id: cls, quantity: 50 });
    await count(TEACHER, id, 45);
    await t.as(ADMIN, `select public.inventory_remove($1)`, [id]);
    const log = await t.as<{ action: string; who: string }>(
      ADMIN,
      `select action, who from public.inventory_log_list($1)`,
      [org]
    );
    expect(log.map((l) => l.action)).toEqual(['remove', 'count', 'add']);
    expect(log.every((l) => l.who.length > 0)).toBe(true);
    await expect(
      t.as(TEACHER, `select * from public.inventory_log_list($1)`, [org])
    ).rejects.toThrow(/admins/);
  });
});
