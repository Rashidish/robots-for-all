// Kit store KS-c1 (migration 0463): paid orders handed to the fulfilment partner in a batch, the
// batch's CSV rows (kits with the partner's SKU and the address), tracking and delivery shown to
// the adult. Only shop managers and owners; every step, downloads too, in the audit log.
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
const place = async (items: { kit: string; qty: number }[] = [{ kit: 'rhino-kit', qty: 1 }]) =>
  (
    await t.as<{ ref: string }>(
      TEACHER,
      `select public.create_order($1, null, $2, 'eft'::public.pay_method, null) as ref`,
      [JSON.stringify(items), JSON.stringify(ADDRESS)]
    )
  )[0]?.ref ?? '';
const paid = async (ref: string) => {
  const [o] = await t.owner<{ total: number }>(
    `select total_cents as total from public.orders where reference = $1`,
    [ref]
  );
  await t.as(SHOP, `select public.shop_mark_paid($1, $2, 'FNB 1234')`, [ref, o?.total ?? 0]);
};
const stage = async (ref: string) =>
  (await t.as<{ v: { stage: string } }>(TEACHER, `select public.order_view($1) as v`, [ref]))[0]?.v
    .stage;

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
    JSON.stringify({
      vat_percent: 15,
      delivery_small_cents: 6000,
      address_keep_months: 60,
      partner_name: 'Cape Kits'
    })
  ]);
  for (const [id, sku] of [
    ['rhino-kit', 'CK-RHINO'],
    ['gear-kit', null]
  ] as const)
    await t.as(
      SHOP,
      `select public.save_kit($1, 'robot', $1, null, null, null, 10000, 'small',
         $2, 'available', '[{"part":"microbit","qty":1}]')`,
      [id, sku]
    );
  await t.as(ROOT, `select public.record_legal_signoff('kit_store', $1)`, [
    'Checkout wording signed off on 2026-12-08'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('kit_store', true)`);
});

describe('hand-off to the partner and tracking (migration 0463)', () => {
  it('hands paid orders to the partner in one batch; the CSV rows carry SKUs and the address', async () => {
    const a = await place([
      { kit: 'rhino-kit', qty: 2 },
      { kit: 'gear-kit', qty: 1 }
    ]);
    const unpaid = await place();
    await paid(a);
    expect(await stage(a)).toBe('to_send');
    expect(await stage(unpaid)).toBe('awaiting_payment');
    const [before] = await t.as<{ h: { waiting: number; partner: string } }>(
      SHOP,
      `select public.shop_handoffs() as h`
    );
    expect(before?.h).toMatchObject({ waiting: 1, partner: 'Cape Kits' });
    const [{ id } = { id: '' }] = await t.as<{ id: string }>(
      SHOP,
      `select public.shop_handoff_make() as id`
    );
    expect(await stage(a)).toBe('with_partner');
    await expect(t.as(SHOP, `select public.shop_handoff_make()`)).rejects.toThrow(/no paid orders/);
    const rows = await t.as<Record<string, unknown>>(
      SHOP,
      `select * from public.shop_handoff_rows($1)`,
      [id]
    );
    expect(rows).toEqual([
      expect.objectContaining({ reference: a, partner_sku: 'CK-RHINO', qty: 2, town: 'Durban' }),
      expect.objectContaining({ reference: a, partner_sku: null, kit: 'gear-kit', qty: 1 })
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/teacher@example/);
    const audit = await t.service<{ action: string }>(
      `select action from public.audit_log where action like 'shop.handoff%' order by id`
    );
    expect(audit.map((x) => x.action)).toEqual(['shop.handoff_made', 'shop.handoff_downloaded']);
  });

  it('tracking and delivery, shown to the adult; only after the hand-off', async () => {
    const a = await place();
    await paid(a);
    await expect(
      t.as(SHOP, `select public.shop_set_tracking($1, 'The Courier Guy', 'TCG123456')`, [a])
    ).rejects.toThrow(/partner first/);
    await expect(t.as(SHOP, `select public.shop_mark_delivered($1)`, [a])).rejects.toThrow(
      /tracking number first/
    );
    await t.as(SHOP, `select public.shop_handoff_make()`);
    await expect(
      t.as(SHOP, `select public.shop_set_tracking($1, 'The Courier Guy', '<x>')`, [a])
    ).rejects.toThrow(/tracking number has/);
    await t.as(SHOP, `select public.shop_set_tracking($1, 'The Courier Guy', 'tcg 123456')`, [a]);
    const [mine] = await t.as<Record<string, unknown>>(
      TEACHER,
      `select stage, carrier, tracking_number from public.my_orders()`
    );
    expect(mine).toEqual({
      stage: 'on_the_way',
      carrier: 'The Courier Guy',
      tracking_number: 'TCG 123456'
    });
    await t.as(SHOP, `select public.shop_mark_delivered($1)`, [a]);
    expect(await stage(a)).toBe('delivered');
    await expect(
      t.as(SHOP, `select public.shop_set_tracking($1, 'Other', 'X12345')`, [a])
    ).rejects.toThrow(/already delivered/);
    const [view] = await t.as<{ v: Record<string, unknown> }>(
      TEACHER,
      `select public.order_view($1) as v`,
      [a]
    );
    expect(view?.v).not.toHaveProperty('handoff_id');
  });

  it('nobody but a shop manager or owner hands off or adds tracking', async () => {
    const a = await place();
    await paid(a);
    for (const sql of [
      `select public.shop_handoffs()`,
      `select public.shop_handoff_make()`,
      `select public.shop_order_fulfilment('${a}')`
    ])
      await expect(t.as(TEACHER, sql)).rejects.toThrow(/shop manager/);
  });
});
