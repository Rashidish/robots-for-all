// Kit store KS-b3 (migration 0130): shop managers see orders (the full address only for one order),
// mark EFT and purchase-order payments received at the order's total, and cancel unpaid orders,
// all in the audit log. Nobody else can.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SHOP = '00000000-0000-4000-8000-000000000002';
const TEACHER = '00000000-0000-4000-8000-000000000004';
let t: TestDb;

const ADDRESS = {
  name: 'Ms N. Dlamini',
  line1: '12 School Road',
  town: 'Durban',
  province: 'KZN',
  postal_code: '4001',
  phone: '082 123 4567'
};
const place = async (method: string, po: string | null = null) =>
  (
    await t.as<{ ref: string }>(
      TEACHER,
      `select public.create_order($1, null, $2, $3::public.pay_method, $4) as ref`,
      [JSON.stringify([{ kit: 'rhino-kit', qty: 1 }]), JSON.stringify(ADDRESS), method, po]
    )
  )[0]?.ref ?? '';

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [SHOP]: 'shop@example.org',
    [TEACHER]: 'teacher@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'shop_manager')`, [SHOP]);
  await t.as(TEACHER, `select public.touch_adult()`);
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

describe('orders in the back office (migration 0130)', () => {
  it('lists orders with town and province only; the full address for one order', async () => {
    const ref = await place('eft');
    const list = await t.as<Record<string, unknown>>(
      SHOP,
      `select * from public.shop_orders_admin()`
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ reference: ref, place: 'Durban, KZN', ship_to: null });
    const [one] = await t.as<Record<string, unknown>>(
      SHOP,
      `select * from public.shop_orders_admin($1)`,
      [ref.toLowerCase()]
    );
    expect(one?.ship_to).toMatchObject({ line1: '12 School Road', phone: '082 123 4567' });
    expect(
      await t.as(SHOP, `select reference from public.shop_orders_admin(null, 'paid')`)
    ).toEqual([]);
    await expect(t.as(TEACHER, `select * from public.shop_orders_admin()`)).rejects.toThrow(
      /shop manager/
    );
  });

  it('marks an EFT payment received at the order’s total, once, in the audit log', async () => {
    const ref = await place('eft');
    await expect(
      t.as(SHOP, `select public.shop_mark_paid($1, 100, 'FNB 1234')`, [ref])
    ).rejects.toThrow(/total/);
    await expect(t.as(SHOP, `select public.shop_mark_paid($1, 17500, '')`, [ref])).rejects.toThrow(
      /bank/
    );
    await expect(
      t.as(TEACHER, `select public.shop_mark_paid($1, 17500, 'FNB 1234')`, [ref])
    ).rejects.toThrow(/shop manager/);
    await t.as(SHOP, `select public.shop_mark_paid($1, 17500, 'FNB 1234')`, [ref]);
    const [row] = await t.as<Record<string, unknown>>(
      SHOP,
      `select status, payment, payment_by from public.shop_orders_admin($1)`,
      [ref]
    );
    expect(row).toEqual({ status: 'paid', payment: 'succeeded', payment_by: 'eft' });
    await expect(
      t.as(SHOP, `select public.shop_mark_paid($1, 17500, 'FNB 1234')`, [ref])
    ).rejects.toThrow(/waits for payment/);
    const audit = await t.service<{ action: string; actor: string }>(
      `select action, user_id::text as actor from public.audit_log where action = 'shop.order_marked_paid'`
    );
    expect(audit).toEqual([{ action: 'shop.order_marked_paid', actor: SHOP }]);
  });

  it('never marks a card order by hand, and cancels an unpaid order with a reason', async () => {
    const card = await place('card');
    await expect(
      t.as(SHOP, `select public.shop_mark_paid($1, 17500, 'FNB 1234')`, [card])
    ).rejects.toThrow(/EFT or purchase-order/);
    const po = await place('po', 'PO 17');
    await expect(t.as(SHOP, `select public.shop_cancel_order($1, '')`, [po])).rejects.toThrow(
      /reason/
    );
    await t.as(SHOP, `select public.shop_cancel_order($1, 'School cancelled the purchase order')`, [
      po
    ]);
    const [row] = await t.as<{ status: string }>(
      SHOP,
      `select status from public.shop_orders_admin($1)`,
      [po]
    );
    expect(row?.status).toBe('cancelled');
    const audit = await t.service<{ reason: string }>(
      `select after ->> 'reason' as reason from public.audit_log where action = 'shop.order_cancelled'`
    );
    expect(audit).toEqual([{ reason: 'School cancelled the purchase order' }]);
  });
});
