// Inventory IN-b4 (migration 0342; spec docs/specs/inventory.md IN-7, IN-14): a confirmed
// sponsored delivery adds its kits and their parts to the school's inventory, once, logged.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SHOP = '00000000-0000-4000-8000-000000000002';
const LEAD = '00000000-0000-4000-8000-000000000003';
const TEACHER = '00000000-0000-4000-8000-000000000004';
let t: TestDb;
let school = '';

const ADDRESS = {
  name: 'Sunrise Primary',
  line1: '4 Main Road',
  town: 'Soweto',
  province: 'GP',
  postal_code: '1804',
  phone: '011 123 4567'
};
const ask = (user: string, org: string, qty = 2, reason = 'For our Grade 5 robotics club') =>
  t.as<{ id: string }>(user, `select public.request_kits($1, 'rhino-kit', $2, $3, $4) as id`, [
    org,
    qty,
    reason,
    JSON.stringify(ADDRESS)
  ]);

const registerSchool = async (name: string, emis: string, quintile: number) => {
  const [row] = await t.as<{ id: string }>(
    LEAD,
    `select public.register_organisation('school', $1, 'Gauteng', $2, null) as id`,
    [name, emis]
  );
  await t.owner(
    `update public.organisations set verified_at = now(), verified_route = 'official_email',
       quintile = $2 where id = $1`,
    [row?.id, quintile]
  );
  return row?.id ?? '';
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [SHOP]: 'shop@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'shop_manager')`, [SHOP]);
  for (const u of [LEAD, TEACHER]) await t.as(u, `select public.touch_adult()`);
  school = await registerSchool('Sunrise Primary', '700111222', 2);
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  await t.as(SHOP, `select public.save_shop_settings($1)`, [
    JSON.stringify({ vat_percent: 15, delivery_small_cents: 6000 })
  ]);
  await t.as(
    SHOP,
    `select public.save_kit('rhino-kit', 'robot', 'Rhino kit', null, null, null, 10000, 'small',
       null, 'available', '[{"part":"microbit","qty":1},{"part":"dc-motor","qty":2}]')`
  );
  await t.as(ROOT, `select public.record_legal_signoff('kit_store', $1)`, [
    'Checkout wording signed off on 2026-12-08'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('kit_store', true)`);
});

const sponsored = async (qty = 3) => {
  const [r] = await ask(LEAD, school, qty);
  const id = r?.id ?? '';
  await t.as(SHOP, `select public.shop_review_kit_request($1, true, null)`, [id]);
  const [o] = await t.as<{ ref: string }>(
    TEACHER,
    `select public.create_sponsor_order($1, 'eft', null, false) as ref`,
    [id]
  );
  await t.as(SHOP, `select public.shop_mark_paid($1, 40500, 'FNB 1234')`, [o?.ref]);
  return id;
};
const confirm = (id: string) => t.as(LEAD, `select public.confirm_kit_delivery($1, 30)`, [id]);
interface Listing {
  items: {
    kind: string;
    name: string;
    quantity: number;
    source: string;
    class_id: string | null;
    kit_parts: { part: string; expected: number; missing: number }[];
  }[];
}
const list = async () => {
  const [row] = await t.as<{ l: Listing }>(LEAD, `select public.inventory_list($1) as l`, [school]);
  return row?.l.items ?? [];
};

describe('sponsored kits arrive loaded (IN-b4)', () => {
  it('adds the delivered kits and their parts to the inventory once, logged', async () => {
    const id = await sponsored(3);
    expect(await list()).toEqual([]);
    await confirm(id);
    expect(await list()).toMatchObject([
      {
        kind: 'kit',
        name: 'Rhino kit',
        quantity: 3,
        source: 'sponsored',
        class_id: null,
        kit_parts: [
          { part: 'dc-motor', expected: 2, missing: 0 },
          { part: 'microbit', expected: 1, missing: 0 }
        ]
      }
    ]);
    const log = await t.as<{ action: string }>(
      LEAD,
      `select action from public.inventory_log_list($1)`,
      [school]
    );
    expect(log.map((l) => l.action)).toEqual(['add']);
    // A status change after delivery never adds it again.
    await t.owner(`update public.kit_requests set status = 'delivered' where id = $1`, [id]);
    expect(await list()).toHaveLength(1);
  });

  it('adds nothing while the school has the inventory switched off', async () => {
    const id = await sponsored(3);
    await t.owner(`update public.module_switches set is_on = false where module = 'inventory'`);
    await confirm(id);
    await t.owner(`update public.module_switches set is_on = true where module = 'inventory'`);
    expect(await list()).toEqual([]);
    const [r] = await t.owner<{ status: string }>(
      `select status from public.kit_requests where id = $1`,
      [id]
    );
    expect(r?.status).toBe('delivered');
  });
});
