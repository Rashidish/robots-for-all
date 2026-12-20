// Event merchandise and donations (migration 0302; event builder EV-58, EV-42): items, orders
// priced by the database, card payment through the shop service, stock holds, collection.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const BUYER = '00000000-0000-4000-8000-000000000012';
const STRANGER = '00000000-0000-4000-8000-000000000013';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const sw = (key: string) =>
  t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now() where key = $1`,
    [key]
  );

interface Sales {
  charge_block: string | null;
  donations_on: boolean;
  items: { id: string; name: string; left: number | null; on_sale: boolean }[];
  mine: { reference: string; status: string; total_cents: number }[];
  orders?: { reference: string; buyer: string; collected: boolean }[] | null;
  totals?: { orders: number; merch_cents: number; donation_cents: number } | null;
}
const sales = async (who: string) =>
  (await one(t.as<{ s: Sales | null }>(who, `select public.event_sales($1) as s`, [comp]))).s;
const addItem = async (p: Record<string, unknown>) =>
  (
    await one(
      t.as<{ id: string }>(ROOT, `select public.save_merch_item($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify(p)
      ])
    )
  ).id;
const order = async (who: string, lines: unknown[], give = 0) =>
  (
    await one(
      t.as<{ o: { reference: string; total_cents: number; status: string } }>(
        who,
        `select public.sale_order_create($1, $2::jsonb, $3) as o`,
        [comp, JSON.stringify(lines), give]
      )
    )
  ).o;
const pay = async (ref: string, who: string, pref: string, amount: number) => {
  await t.service(`select public.sale_payment_start($1, $2, 'test', $3)`, [ref, who, pref]);
  return (
    await one(
      t.service<{ s: string | null }>(
        `select public.sale_payment_result('test', $1, true, $2) as s`,
        [pref, amount]
      )
    )
  ).s;
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [BUYER]: 'sam@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [BUYER, STRANGER]) await t.as(u, `select public.touch_adult()`);
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      ROOT,
      `select public.save_official_competition(null, 'Rhino Run', 'A line race for everyone.',
         'robot_timed'::public.competition_format, null, array['4-6'], $1::timestamptz,
         $2::timestamptz, 1, 3, 3) as id`,
      [inDays(-1), inDays(10)]
    )
  ));
  await t.as(ROOT, `select public.set_official_competition_status($1, 'open')`, [comp]);
});

describe('event merchandise and donations', () => {
  it('sells nothing until the legal switch and the back office allow it', async () => {
    const shirt = await addItem({ name: 'Rhino T-shirt', price_cents: 12000, sizes: ['S', 'M'] });
    const s = await sales(BUYER);
    expect(s?.charge_block).not.toBeNull();
    expect(s?.items.map((i) => i.name)).toEqual(['Rhino T-shirt']);
    await expect(order(BUYER, [{ item: shirt, size: 'M', qty: 1 }])).rejects.toThrow();
  });

  it('prices, holds stock, takes payment and marks collected', async () => {
    await sw('event_payments');
    await t.as(ROOT, `select public.set_event_charges($1, true)`, [comp]);
    const shirt = await addItem({
      name: 'Rhino T-shirt',
      price_cents: 12000,
      stock: 2,
      sizes: ['S', 'M']
    });
    await expect(
      t.as(BUYER, `select public.save_merch_item($1, null, '{"name":"x","price_cents":100}')`, [
        comp
      ])
    ).rejects.toThrow(/organiser/);
    await expect(order(BUYER, [{ item: shirt, qty: 1 }])).rejects.toThrow(/size/);
    await expect(order(BUYER, [{ item: shirt, size: 'XL', qty: 1 }])).rejects.toThrow(/size/);
    await expect(order(BUYER, [], 2000)).rejects.toThrow(/no donations/);
    await t.as(ROOT, `select public.set_event_donations($1, true, 'Kits for our school club')`, [
      comp
    ]);
    const o = await order(BUYER, [{ item: shirt, size: 'M', qty: 2 }], 5000);
    expect(o.total_cents).toBe(29000);
    expect(o.reference).toMatch(/^M-\d{4}-[A-Z0-9]{6}$/);
    const ev = (who: string) =>
      one(
        t.as<{ c: string | null }>(who, `select public.sale_order_event($1) as c`, [o.reference])
      );
    expect((await ev(BUYER)).c).toBe(comp);
    expect((await ev(STRANGER)).c).toBeNull();
    // The stock is held for this order.
    await expect(order(STRANGER, [{ item: shirt, size: 'S', qty: 1 }])).rejects.toThrow(/left/);
    expect((await sales(STRANGER))?.items[0]?.left).toBe(0);
    // Someone else's order is not theirs to pay.
    await expect(
      t.service(`select public.sale_payment_start($1, $2, 'test', 'test_nope0001')`, [
        o.reference,
        STRANGER
      ])
    ).rejects.toThrow(/no such order/);
    await t.service(`select public.sale_payment_start($1, $2, 'test', 'test_sale0001')`, [
      o.reference,
      BUYER
    ]);
    await expect(
      t.service(`select public.sale_payment_result('test', 'test_sale0001', true, 100)`)
    ).rejects.toThrow(/does not match/);
    expect(
      (
        await one(
          t.service<{ s: string | null }>(
            `select public.sale_payment_result('test', 'other_ref', true, 100) as s`
          )
        )
      ).s
    ).toBeNull();
    expect(
      (
        await one(
          t.service<{ s: string }>(
            `select public.sale_payment_result('test', 'test_sale0001', true, 29000) as s`
          )
        )
      ).s
    ).toBe('paid');
    const org = await sales(ROOT);
    expect(org?.totals).toEqual({ orders: 1, merch_cents: 24000, donation_cents: 5000 });
    expect(org?.orders?.[0]?.collected).toBe(false);
    await expect(
      t.as(BUYER, `select public.mark_sale_collected($1, true)`, [o.reference])
    ).rejects.toThrow(/organiser/);
    await t.as(ROOT, `select public.mark_sale_collected($1, true)`, [o.reference]);
    expect((await sales(ROOT))?.orders?.[0]?.collected).toBe(true);
    expect((await sales(BUYER))?.mine[0]?.status).toBe('paid');
    expect((await sales(BUYER))?.orders).toBeNull();
  });

  it('frees the stock when an order is cancelled, and gives on its own', async () => {
    await sw('event_payments');
    await t.as(ROOT, `select public.set_event_charges($1, true)`, [comp]);
    const cap = await addItem({ name: 'Club cap', price_cents: 6000, stock: 1 });
    const o = await order(BUYER, [{ item: cap, qty: 1 }]);
    await expect(order(STRANGER, [{ item: cap, qty: 1 }])).rejects.toThrow(/left/);
    await t.as(BUYER, `select public.cancel_sale_order($1)`, [o.reference]);
    const o2 = await order(STRANGER, [{ item: cap, qty: 1 }]);
    expect(await pay(o2.reference, STRANGER, 'test_cap00001', 6000)).toBe('paid');
    await expect(order(BUYER, [], 500)).rejects.toThrow();
    await t.as(ROOT, `select public.set_event_donations($1, true, 'Prizes')`, [comp]);
    await expect(order(BUYER, [], 500)).rejects.toThrow(/R10/);
    const g = await order(BUYER, [], 1000);
    expect(await pay(g.reference, BUYER, 'test_give0001', 1000)).toBe('paid');
    expect((await sales(ROOT))?.totals).toEqual({
      orders: 2,
      merch_cents: 6000,
      donation_cents: 1000
    });
  });

  it('hides the shop when both blocks are off for the event', async () => {
    await t.owner(
      `update public.module_switches set is_on = false where module in ('event_merch', 'event_donations')`
    );
    expect(await sales(BUYER)).toBeNull();
    await expect(addItem({ name: 'Rhino T-shirt', price_cents: 12000 })).rejects.toThrow(
      /switched off/
    );
  });
});
