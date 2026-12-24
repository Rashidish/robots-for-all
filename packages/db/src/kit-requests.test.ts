// Kit store KS-d1 (migration 0131): verified no-fee schools ask for kits; a shop manager reviews
// each request before sponsors see it; the public list never shows the address or who asked.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SHOP = '00000000-0000-4000-8000-000000000002';
const LEAD = '00000000-0000-4000-8000-000000000003';
const TEACHER = '00000000-0000-4000-8000-000000000004';
let t: TestDb;
let school = '';
let rich = '';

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
  rich = await registerSchool('Hilltop College', '700333444', 5);
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  await t.as(SHOP, `select public.save_shop_settings($1)`, [
    JSON.stringify({ vat_percent: 15, delivery_small_cents: 6000 })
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

describe('kit requests (migration 0131)', () => {
  it('only the admin of a verified no-fee school asks, within the limits', async () => {
    await expect(ask(TEACHER, school)).rejects.toThrow(/school's admin/);
    await expect(ask(LEAD, rich)).rejects.toThrow(/no-fee/);
    await expect(ask(LEAD, school, 21)).rejects.toThrow(/1 to 20/);
    await expect(ask(LEAD, school, 2, 'short')).rejects.toThrow(/10 to 300/);
    for (let i = 0; i < 3; i++) await ask(LEAD, school);
    await expect(ask(LEAD, school)).rejects.toThrow(/at most 3/);
    const mine = await t.as<{ name: string; requests: unknown[] }>(
      LEAD,
      `select name, requests from public.my_kit_request_schools()`
    );
    expect(mine).toHaveLength(1);
    expect(mine[0]?.name).toBe('Sunrise Primary');
    expect(mine[0]?.requests).toHaveLength(3);
    expect(await t.as(TEACHER, `select * from public.my_kit_request_schools()`)).toEqual([]);
    await expect(t.as(LEAD, `select * from public.kit_requests`)).rejects.toThrow();
  });

  it('is public only once reviewed, without the address or who asked', async () => {
    const [r] = await ask(LEAD, school);
    expect(await t.anon(`select * from public.open_kit_requests()`)).toEqual([]);
    await expect(
      t.as(LEAD, `select public.shop_review_kit_request($1, true, null)`, [r?.id])
    ).rejects.toThrow(/shop manager/);
    await t.as(SHOP, `select public.shop_review_kit_request($1, true, null)`, [r?.id]);
    const list = await t.anon<Record<string, unknown>>(`select * from public.open_kit_requests()`);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      school: 'Sunrise Primary',
      quintile: 2,
      kit_name: 'Rhino kit',
      qty: 2,
      each_cents: 11500,
      reason: 'For our Grade 5 robotics club'
    });
    expect(Object.keys(list[0] ?? {})).not.toContain('ship_to');
    await t.as(ROOT, `select public.set_legal_switch('kit_store', false)`);
    expect(await t.anon(`select * from public.open_kit_requests()`)).toEqual([]);
  });

  it('declines with a note the school sees, and the address goes; withdraw likewise', async () => {
    const [a] = await ask(LEAD, school);
    const [b] = await ask(LEAD, school);
    await expect(
      t.as(SHOP, `select public.shop_review_kit_request($1, false, '')`, [a?.id])
    ).rejects.toThrow(/say why/);
    await t.as(SHOP, `select public.shop_review_kit_request($1, false, 'Please name the grade')`, [
      a?.id
    ]);
    await t.as(LEAD, `select public.withdraw_kit_request($1)`, [b?.id]);
    const rows = await t.owner<{ status: string; ship_to: unknown; review_note: string | null }>(
      `select status, ship_to, review_note from public.kit_requests order by created_at`
    );
    expect(rows).toEqual([
      { status: 'declined', ship_to: null, review_note: 'Please name the grade' },
      { status: 'withdrawn', ship_to: null, review_note: null }
    ]);
    const audit = await t.service<{ action: string }>(
      `select action from public.audit_log where action = 'shop.kit_request_reviewed'`
    );
    expect(audit).toHaveLength(1);
  });
});

describe('sponsors pay for a request (migration 0132)', () => {
  const SPONSOR = TEACHER;
  const openRequest = async () => {
    const [r] = await ask(LEAD, school, 2);
    await t.as(SHOP, `select public.shop_review_kit_request($1, true, null)`, [r?.id]);
    return r?.id ?? '';
  };
  const sponsor = (id: string, method = 'eft', anonymous = false) =>
    t.as<{ ref: string }>(
      SPONSOR,
      `select public.create_sponsor_order($1, $2::public.pay_method, null, $3) as ref`,
      [id, method, anonymous]
    );

  it('prices the order from the kit, sends it to the school, and hides the address', async () => {
    const id = await openRequest();
    const [o] = await sponsor(id, 'eft', true);
    const [v] = await t.as<{ v: Record<string, unknown> }>(
      SPONSOR,
      `select public.order_view($1) as v`,
      [o?.ref]
    );
    expect(v?.v).toMatchObject({
      total_cents: 2 * 11500 + 6000,
      ship_to: null,
      sponsored_school: 'Sunrise Primary',
      sponsor_anonymous: true
    });
    const [shop] = await t.as<{ v: { ship_to: { line1: string } } }>(
      SHOP,
      `select public.order_view($1) as v`,
      [o?.ref]
    );
    expect(shop?.v.ship_to.line1).toBe('4 Main Road');
  });

  it('holds the request while one sponsor pays; sponsored once paid; open again if cancelled', async () => {
    const id = await openRequest();
    const [first] = await sponsor(id);
    expect(await t.anon(`select * from public.open_kit_requests()`)).toEqual([]);
    await expect(sponsor(id)).rejects.toThrow(/another sponsor/);
    await t.as(SPONSOR, `select public.cancel_my_order($1)`, [first?.ref]);
    expect(await t.anon(`select id from public.open_kit_requests()`)).toEqual([{ id }]);
    const [second] = await sponsor(id);
    await t.as(SHOP, `select public.shop_mark_paid($1, 29000, 'FNB 9876')`, [second?.ref]);
    const [r] = await t.owner<{ status: string }>(
      `select status from public.kit_requests where id = $1`,
      [id]
    );
    expect(r?.status).toBe('sponsored');
    await expect(sponsor(id)).rejects.toThrow(/not waiting for a sponsor/);
    const audit = await t.service<{ action: string }>(
      `select action from public.audit_log where action = 'shop.kit_request_sponsored'`
    );
    expect(audit).toHaveLength(1);
  });

  it('takes no new request or sponsor while sponsoring a kit is off, keeping what is there (MOD-g4z)', async () => {
    const id = await openRequest();
    await t.owner(
      `insert into public.module_sub_values (sub, level, organisation_id, is_on, reason)
       values ('kit_store.sponsor', 'organisation', $1, false, 'Paused while kits are restocked')`,
      [school]
    );
    await expect(ask(LEAD, school)).rejects.toThrow(/switched off/);
    expect(await t.anon(`select * from public.open_kit_requests()`)).toEqual([]);
    await expect(sponsor(id)).rejects.toThrow(/switched off/);
    expect(
      await t.owner<{ status: string }>(`select status from public.kit_requests where id = $1`, [
        id
      ])
    ).toEqual([{ status: 'open' }]);
    await t.owner(`delete from public.module_sub_values where sub = 'kit_store.sponsor'`);
    expect(await t.anon(`select id from public.open_kit_requests()`)).toEqual([{ id }]);
  });

  it('refuses a request still in review', async () => {
    const [r] = await ask(LEAD, school);
    await expect(sponsor(r?.id ?? '')).rejects.toThrow(/not waiting for a sponsor/);
  });
});

describe('the school confirms delivery (migration 0133)', () => {
  const sponsored = async () => {
    const [r] = await ask(LEAD, school, 3);
    const id = r?.id ?? '';
    await t.as(SHOP, `select public.shop_review_kit_request($1, true, null)`, [id]);
    const [o] = await t.as<{ ref: string }>(
      TEACHER,
      `select public.create_sponsor_order($1, 'eft', null, false) as ref`,
      [id]
    );
    await t.as(SHOP, `select public.shop_mark_paid($1, 40500, 'FNB 1234')`, [o?.ref]);
    return { id, ref: o?.ref ?? '' };
  };
  const confirm = (user: string, id: string, learners: number) =>
    t.as(user, `select public.confirm_kit_delivery($1, $2)`, [id, learners]);

  it('only the admin confirms a sponsored request; the address goes; counts go to reports', async () => {
    const [early] = await ask(LEAD, school);
    await expect(confirm(LEAD, early?.id ?? '', 30)).rejects.toThrow(/only sponsored/);
    const { id } = await sponsored();
    await expect(confirm(TEACHER, id, 30)).rejects.toThrow(/school's admin/);
    await expect(confirm(LEAD, id, 0)).rejects.toThrow(/how many learners/);
    await confirm(LEAD, id, 90);
    const [r] = await t.owner<{ status: string; ship_to: unknown; learners: number }>(
      `select status, ship_to, learners from public.kit_requests where id = $1`,
      [id]
    );
    expect(r).toEqual({ status: 'delivered', ship_to: null, learners: 90 });
    await expect(confirm(LEAD, id, 90)).rejects.toThrow(/only sponsored/);
    const stats = await t.owner<{ measure: string; value: string; province: string }>(
      `select measure, value::text, province from public.stats_daily
        where measure in ('kits_delivered', 'sponsored_learners') order by measure`
    );
    expect(stats).toEqual([
      { measure: 'kits_delivered', value: '3', province: 'Gauteng' },
      { measure: 'sponsored_learners', value: '90', province: 'Gauteng' }
    ]);
    const [s] = await t.as<{ requests: { status: string; learners: number }[] }>(
      LEAD,
      `select requests from public.my_kit_request_schools()`
    );
    expect(s?.requests[0]).toMatchObject({ status: 'delivered', learners: 90 });
  });

  it('tells the sponsor once, by email, through the notify service only', async () => {
    const { id, ref } = await sponsored();
    expect(await t.service(`select * from public.sponsor_mail_due()`)).toEqual([]);
    await confirm(LEAD, id, 40);
    await expect(t.as(LEAD, `select * from public.sponsor_mail_due()`)).rejects.toThrow();
    const due = await t.service<Record<string, unknown>>(
      `select email, school, kit, qty, learners, reference from public.sponsor_mail_due()`
    );
    expect(due).toEqual([
      {
        email: 'teacher@example.org',
        school: 'Sunrise Primary',
        kit: 'Rhino kit',
        qty: 3,
        learners: 40,
        reference: ref
      }
    ]);
    await t.service(`select public.sponsor_mail_sent($1)`, [id]);
    expect(await t.service(`select * from public.sponsor_mail_due()`)).toEqual([]);
  });
});
