// Board care BC-7 (migration 0273): the inventory's care check. Bag, case and battery holder state
// on each item, why a broken item broke, the stock take's care check in the log, and why boards
// break counted monthly as care_broken.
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

interface Care {
  condition: string;
  broken_reason: string | null;
  care_bag: string | null;
  care_case: string | null;
  care_battery: string | null;
}
const item = async (who: string, id: string) =>
  (await list(who)).items.find((i) => i.id === id) as unknown as Care;

describe('the care check (BC-7)', () => {
  it('saves bag, case and battery state; broken asks a reason, unknown when none', async () => {
    const kit = await save(ADMIN, {
      kind: 'kit',
      name: 'Sakha kit',
      quantity: 2,
      care_bag: 'ok',
      care_case: 'missing',
      care_battery: 'damaged'
    });
    expect(await item(ADMIN, kit)).toMatchObject({
      condition: 'good',
      broken_reason: null,
      care_bag: 'ok',
      care_case: 'missing',
      care_battery: 'damaged'
    });
    await save(ADMIN, { kind: 'kit', name: 'Sakha kit', quantity: 2, condition: 'broken' }, kit);
    expect(await item(ADMIN, kit)).toMatchObject({ condition: 'broken', broken_reason: 'unknown' });
    await save(
      ADMIN,
      { kind: 'kit', name: 'Sakha kit', quantity: 2, condition: 'good', broken_reason: 'water' },
      kit
    );
    expect((await item(ADMIN, kit)).broken_reason).toBeNull();
    await expect(
      save(ADMIN, { kind: 'kit', name: 'Sakha kit', care_bag: 'lost' }, kit)
    ).rejects.toThrow();
    await expect(
      save(
        ADMIN,
        { kind: 'kit', name: 'Sakha kit', condition: 'broken', broken_reason: 'lightning' },
        kit
      )
    ).rejects.toThrow();
  });

  it('the stock take records the care check in the log; strangers cannot', async () => {
    const board = await save(TEACHER, {
      kind: 'part',
      part: 'microbit',
      class_id: cls,
      quantity: 8
    });
    const [{ id: take } = { id: '' }] = await t.as<{ id: string }>(
      TEACHER,
      `select public.inventory_stocktake_start($1, $2) as id`,
      [org, cls]
    );
    await t.as(TEACHER, `select public.inventory_care($1, $2, $3)`, [
      board,
      JSON.stringify({ condition: 'broken', broken_reason: 'static', care_bag: 'missing' }),
      take
    ]);
    expect(await item(TEACHER, board)).toMatchObject({
      condition: 'broken',
      broken_reason: 'static',
      care_bag: 'missing',
      care_case: null
    });
    const [log] = await t.owner<{ action: string; stocktake_id: string }>(
      `select action, stocktake_id from public.inventory_log where item_id = $1 and action = 'care'`,
      [board]
    );
    expect(log).toEqual({ action: 'care', stocktake_id: take });
    await expect(
      t.as(STRANGER, `select public.inventory_care($1, $2)`, [board, JSON.stringify({})])
    ).rejects.toThrow();
    await expect(
      asLearner(`select public.inventory_care($1, $2)`, [board, JSON.stringify({})])
    ).rejects.toThrow();
  });

  it('counts why boards break, by reason, each month', async () => {
    const a = await save(ADMIN, {
      kind: 'part',
      part: 'microbit',
      quantity: 3,
      condition: 'broken',
      broken_reason: 'short'
    });
    await save(ADMIN, {
      kind: 'part',
      part: 'microbit',
      quantity: 2,
      condition: 'broken',
      broken_reason: 'dropped'
    });
    await save(ADMIN, { kind: 'consumable', name: 'Glue', quantity: 5, condition: 'broken' });
    expect(a).toBeTruthy();
    await t.service(`select public.build_inventory_stats()`);
    const rows = await t.owner<{ kind: string; value: string }>(
      `select kind, value::text from public.stats_daily where measure = 'care_broken' order by kind`
    );
    expect(rows).toEqual([
      { kind: 'dropped', value: '2' },
      { kind: 'short', value: '3' }
    ]);
  });
});
