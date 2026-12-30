// Kit store KS-b1 (migration 0129): a signed-in adult places an order, priced by the server (or
// from their own valid quote), with a delivery address kept on the order only; the shop service
// (service role) starts a card payment and records the verified result. No card data, no
// payment results from anyone else, nothing for learners.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SHOP = '00000000-0000-4000-8000-000000000002';
const TEACHER = '00000000-0000-4000-8000-000000000004';
const OTHER = '00000000-0000-4000-8000-000000000005';
let t: TestDb;

const ADDRESS = {
  name: 'Ms N. Dlamini',
  line1: '12 School Road',
  town: 'Durban',
  province: 'KZN',
  postal_code: '4001',
  phone: '082 123 4567'
};
const order = (
  user: string,
  items: unknown,
  method = 'card',
  extra: { quote?: string | null; ship?: unknown; po?: string | null } = {}
) =>
  t.as<{ ref: string }>(
    user,
    `select public.create_order($1, $2, $3, $4::public.pay_method, $5) as ref`,
    [
      items === null ? null : JSON.stringify(items),
      extra.quote ?? null,
      JSON.stringify(extra.ship ?? ADDRESS),
      method,
      extra.po ?? null
    ]
  );
const view = async (user: string, ref: string) =>
  (
    await t.as<{ o: Record<string, unknown> | null }>(user, `select public.order_view($1) as o`, [
      ref
    ])
  )[0]?.o;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [SHOP]: 'shop@example.org',
    [TEACHER]: 'teacher@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'shop_manager')`, [SHOP]);
  for (const u of [TEACHER, OTHER]) await t.as(u, `select public.touch_adult()`);
  await t.as(SHOP, `select public.save_shop_settings($1)`, [
    JSON.stringify({ vat_percent: 15, delivery_small_cents: 6000, address_keep_months: 60 })
  ]);
  await t.as(
    SHOP,
    `select public.save_kit('rhino-kit', 'robot', 'Rhino kit', null, null, null, 10000, 'small',
       null, 'available', '[{"part":"microbit","qty":1}]')`
  );
  await t.as(ROOT, `select public.record_legal_signoff('kit_store', $1)`, [
    'Checkout wording signed off on 2026-12-08'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('kit_store', true)`);
});

describe('orders (migration 0129)', () => {
  it('an adult orders; the server prices it and keeps the address on the order only', async () => {
    const [row] = await order(TEACHER, [{ kit: 'rhino-kit', qty: 2 }]);
    expect(row?.ref).toMatch(/^O-\d{4}-[A-HJ-NP-Z2-9]{6}$/);
    const o = await view(TEACHER, row?.ref ?? '');
    expect(o).toMatchObject({
      status: 'awaiting_payment',
      pay_method: 'card',
      subtotal_cents: 20000,
      vat_cents: 3000,
      delivery_cents: 6000,
      total_cents: 29000,
      ship_to: { name: 'Ms N. Dlamini', province: 'KZN', postal_code: '4001' },
      payment: null
    });
    expect(o).not.toHaveProperty('adult');
    expect(await view(OTHER, row?.ref ?? '')).toBeNull();
    expect(await view(SHOP, row?.ref ?? '')).not.toBeNull();
    expect(await t.as(TEACHER, `select reference, status from public.my_orders()`)).toEqual([
      { reference: row?.ref, status: 'awaiting_payment' }
    ]);
    await expect(t.as(TEACHER, `select * from public.orders`)).rejects.toThrow();
    await expect(t.as(TEACHER, `select * from public.payments`)).rejects.toThrow();
  });

  it('orders from the adult’s own valid quote keep the quote’s prices', async () => {
    const [q] = await t.as<{ ref: string }>(
      TEACHER,
      `select public.create_quote('[{"kit":"rhino-kit","qty":1}]') as ref`
    );
    await t.as(
      SHOP,
      `select public.save_kit('rhino-kit', 'robot', 'Rhino kit', null, null, null, 99900, 'small',
         null, 'available', '[{"part":"microbit","qty":1}]')`
    );
    const [row] = await order(TEACHER, null, 'po', { quote: q?.ref ?? '', po: 'PO 2027/14' });
    expect(await view(TEACHER, row?.ref ?? '')).toMatchObject({
      total_cents: 17500,
      quote_reference: q?.ref,
      po_number: 'PO 2027/14',
      pay_method: 'po'
    });
    await expect(order(OTHER, null, 'eft', { quote: q?.ref ?? '' })).rejects.toThrow(/not found/);
    await t.owner(`update public.quotes set valid_until = current_date - 1`);
    await expect(order(TEACHER, null, 'eft', { quote: q?.ref ?? '' })).rejects.toThrow(/expired/);
  });

  it('refuses bad addresses, purchase orders without a number, and learners', async () => {
    await expect(order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }], 'po')).rejects.toThrow(
      /purchase order/
    );
    await expect(
      order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }], 'eft', { po: 'PO1' })
    ).rejects.toThrow(/purchase order/);
    for (const ship of [
      { ...ADDRESS, postal_code: '40' },
      { ...ADDRESS, province: 'XX' },
      { ...ADDRESS, phone: '123' },
      { ...ADDRESS, name: ' ' },
      { ...ADDRESS, email: 'x@example.org' }
    ])
      await expect(
        order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }], 'eft', { ship })
      ).rejects.toThrow();
    const claims = JSON.stringify({ role: 'authenticated', sub: TEACHER, kind: 'learner' });
    await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
    await t.db.exec('set role authenticated');
    try {
      await expect(
        t.db.query(
          `select public.create_order('[{"kit":"rhino-kit","qty":1}]', null, $1, 'eft', null)`,
          [JSON.stringify(ADDRESS)]
        )
      ).rejects.toThrow(/adult/);
    } finally {
      await t.db.exec('reset role');
      await t.db.query(`select set_config('request.jwt.claims', '', false)`);
    }
  });

  it('only the shop service starts and settles card payments; the amount must match', async () => {
    const [row] = await order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }]);
    const ref = row?.ref ?? '';
    await expect(
      t.as(TEACHER, `select public.shop_payment_start($1, $2, 'test', 'sess_1234')`, [ref, TEACHER])
    ).rejects.toThrow();
    await expect(
      t.service(`select public.shop_payment_start($1, $2, 'test', 'sess_1234')`, [ref, OTHER])
    ).rejects.toThrow(/not found/);
    const [start] = await t.service<{ amount: number }>(
      `select public.shop_payment_start($1, $2, 'test', 'sess_1234') as amount`,
      [ref, TEACHER]
    );
    expect(start?.amount).toBe(17500);
    expect((await view(TEACHER, ref))?.['payment']).toBe('pending');
    await expect(
      t.as(TEACHER, `select public.shop_payment_result('test', 'sess_1234', true, 17500)`)
    ).rejects.toThrow();
    await expect(
      t.service(`select public.shop_payment_result('test', 'sess_1234', true, 100)`)
    ).rejects.toThrow(/does not match/);
    const [paid] = await t.service<{ s: string }>(
      `select public.shop_payment_result('test', 'sess_1234', true, 17500) as s`
    );
    expect(paid?.s).toBe('paid');
    // A repeated webhook changes nothing.
    const [again] = await t.service<{ s: string }>(
      `select public.shop_payment_result('test', 'sess_1234', false, 17500) as s`
    );
    expect(again?.s).toBe('paid');
    expect(await view(TEACHER, ref)).toMatchObject({ status: 'paid', payment: 'succeeded' });
    await expect(
      t.service(`select public.shop_payment_start($1, $2, 'test', 'sess_5678')`, [ref, TEACHER])
    ).rejects.toThrow(/not waiting/);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'shop.order_paid'`
    );
    expect(audit).toHaveLength(1);
  });

  it('cancels while waiting; clears addresses when their time is up', async () => {
    const [a] = await order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }], 'eft');
    await expect(t.as(OTHER, `select public.cancel_my_order($1)`, [a?.ref])).rejects.toThrow();
    await t.as(TEACHER, `select public.cancel_my_order($1)`, [a?.ref]);
    expect((await view(TEACHER, a?.ref ?? ''))?.['status']).toBe('cancelled');
    await t.owner(`update public.orders set delete_address_after = current_date - 1`);
    const [n] = await t.service<{ n: number }>(`select public.shop_clear_old_addresses() as n`);
    expect(n?.n).toBe(1);
    expect((await view(TEACHER, a?.ref ?? ''))?.['ship_to']).toBeNull();
  });

  it('orders a day follow the platform limit, never above 10 (MOD-g4b)', async () => {
    const set = (value: number) =>
      t.as(
        ROOT,
        `select public.set_module_limit('kit_store.orders_per_person_day', 'platform', null, null, null, null, $1, 'Testing orders a day')`,
        [value]
      );
    await expect(set(11)).rejects.toThrow();
    await set(2);
    await order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }]);
    await order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }]);
    await expect(order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }])).rejects.toThrow(
      /too many orders today/
    );
    await order(OTHER, [{ kit: 'rhino-kit', qty: 1 }]);
  });

  it('makes no new order while checkout is off, keeping quotes and orders already placed (MOD-g4br)', async () => {
    const [a] = await order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }], 'eft');
    const [b] = await order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }], 'eft');
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('kit_store.checkout', 'platform', false, 'Paused while the partner restocks')`
    );
    await expect(order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }])).rejects.toThrow(
      /ordering kits is paused/
    );
    const [q] = await t.as<{ ref: string }>(
      TEACHER,
      `select public.create_quote('[{"kit":"rhino-kit","qty":1}]') as ref`
    );
    expect(q?.ref).toBeTruthy();
    await expect(order(TEACHER, null, 'eft', { quote: q?.ref ?? '' })).rejects.toThrow(/paused/);
    // Orders already placed are kept and can still be cancelled.
    expect((await view(TEACHER, a?.ref ?? ''))?.['status']).toBe('awaiting_payment');
    await t.as(TEACHER, `select public.cancel_my_order($1)`, [b?.ref]);
    expect((await view(TEACHER, b?.ref ?? ''))?.['status']).toBe('cancelled');
    await t.owner(`delete from public.module_sub_values where sub = 'kit_store.checkout'`);
    await order(TEACHER, null, 'eft', { quote: q?.ref ?? '' });
  });

  it('deliveries off: no new order, while orders already placed are still delivered (MOD-g4bv)', async () => {
    const [a] = await order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }], 'eft');
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('kit_store.deliveries', 'platform', false, 'Courier strike this week')`
    );
    await expect(order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }])).rejects.toThrow(
      /ordering kits is paused/
    );
    // The order placed before stays as it was, ready to be paid and sent.
    expect((await view(TEACHER, a?.ref ?? ''))?.['status']).toBe('awaiting_payment');
    await t.owner(`delete from public.module_sub_values where sub = 'kit_store.deliveries'`);
    await order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }]);
  });

  it('no orders while the kit_store switch is off', async () => {
    await t.as(ROOT, `select public.set_legal_switch('kit_store', false)`);
    await expect(order(TEACHER, [{ kit: 'rhino-kit', qty: 1 }])).rejects.toThrow(/not open/);
  });
});
