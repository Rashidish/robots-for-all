// My inventory stored by Robots For All (IN-c2, migration 0245): opt-in, behind its own
// sub-switch that starts off; stored lists stay readable and deletable when it is off; only the
// owner sees their list; deleted with the account.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADULT = '00000000-0000-4000-8000-000000000011';
const OTHER = '00000000-0000-4000-8000-000000000012';
let t: TestDb;

const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  kind: 'part',
  part: 'wooden-skewer',
  name: null,
  code: null,
  quantity: 10,
  place: null,
  reorder_level: null,
  at: 1,
  ...over
});

interface Got {
  choice: string | null;
  can_store: boolean;
  items: { id: string; quantity: number }[];
}
const get = async (who: string) =>
  ((await t.as<{ r: Got }>(who, `select public.my_inventory_get() as r`))[0] as { r: Got }).r;
const store = (who: string, items: unknown[]) =>
  t.as(who, `select public.my_inventory_store($1::jsonb)`, [JSON.stringify(items)]);
const switchOn = (on: boolean) =>
  t.owner(
    `update public.module_sub_values set is_on = $1
      where sub = 'inventory.individual_stored' and level = 'platform'`,
    [on]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADULT]: 'adult@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ADULT, `select public.touch_adult()`);
  await t.as(OTHER, `select public.touch_adult()`);
});

describe('My inventory stored (IN-c2)', () => {
  it('starts switched off: no choice yet, nothing can be stored', async () => {
    expect(await get(ADULT)).toEqual({ choice: null, can_store: false, items: [] });
    await expect(store(ADULT, [item('item-0001')])).rejects.toThrow(/switched off/);
  });

  it('stores, changes and keeps each list to its owner', async () => {
    await switchOn(true);
    await store(ADULT, [item('item-0001'), item('item-0002', { quantity: 3 })]);
    await t.as(ADULT, `select public.my_inventory_put($1::jsonb)`, [
      JSON.stringify(item('item-0002', { quantity: 4, at: 2 }))
    ]);
    const mine = await get(ADULT);
    expect(mine.choice).toBe('stored');
    expect(mine.items.map((i) => [i.id, i.quantity])).toEqual([
      ['item-0001', 10],
      ['item-0002', 4]
    ]);
    expect((await get(OTHER)).items).toEqual([]);
    // Someone who keeps it on the phone can't put items here.
    await expect(
      t.as(OTHER, `select public.my_inventory_put($1::jsonb)`, [JSON.stringify(item('item-0003'))])
    ).rejects.toThrow(/kept on the phone/);
    // No app role reads the tables.
    for (const role of ['anon', 'authenticated']) {
      await t.db.exec(`set role ${role}`);
      await expect(t.db.query('select * from public.my_inventory_items')).rejects.toThrow();
      await t.db.exec('reset role');
    }
  });

  it('refuses bad items and more than 500', async () => {
    await switchOn(true);
    await expect(store(ADULT, [item('item-0001', { quantity: -1 })])).rejects.toThrow(/not right/);
    await expect(store(ADULT, [item('item-0001', { kind: 'board' })])).rejects.toThrow(/not right/);
    await expect(store(ADULT, [item('item-0001', { reorder_level: 2 })])).rejects.toThrow(
      /not right/
    );
    const many = Array.from({ length: 501 }, (_, n) => item(`item-${String(n).padStart(4, '0')}`));
    await expect(store(ADULT, many)).rejects.toThrow(/500/);
    await store(ADULT, [item('board-001', { kind: 'board', part: null, code: 'MB-1234' })]);
  });

  it('switched off: the stored list stays readable, can be deleted and moved to the phone', async () => {
    await switchOn(true);
    await store(ADULT, [item('item-0001'), item('item-0002')]);
    await switchOn(false);
    const got = await get(ADULT);
    expect(got.can_store).toBe(false);
    expect(got.items).toHaveLength(2);
    await expect(
      t.as(ADULT, `select public.my_inventory_put($1::jsonb)`, [JSON.stringify(item('item-0001'))])
    ).rejects.toThrow(/switched off/);
    await t.as(ADULT, `select public.my_inventory_remove('item-0001')`);
    await t.as(ADULT, `select public.my_inventory_keep_on_phone()`);
    expect(await get(ADULT)).toEqual({ choice: 'phone', can_store: false, items: [] });
  });

  it('is deleted with the account', async () => {
    await switchOn(true);
    await store(ADULT, [item('item-0001')]);
    await t.owner(`delete from auth.users where id = $1`, [ADULT]);
    const [left] = await t.owner<{ n: string }>(
      `select (select count(*) from public.my_inventory_items)
            + (select count(*) from public.my_inventory_choice) as n`
    );
    expect(Number(left?.n)).toBe(0);
  });
});
