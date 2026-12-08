// Kit store KS-a1 (migration 0127): kits from catalogue parts and the store settings, changed by
// shop managers and owners with an audit row; the store lists kits only while the kit_store legal
// switch is on, and never to a learner's session.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SHOP = '00000000-0000-4000-8000-000000000002';
const EDITOR = '00000000-0000-4000-8000-000000000003';
const TEACHER = '00000000-0000-4000-8000-000000000004';
let t: TestDb;

const PARTS = [
  { part: 'microbit', qty: 1 },
  { part: 'hobby-motor', qty: 2 }
];
const save = (user: string, id = 'line-follower-kit', parts: unknown = PARTS, price = 45000) =>
  t.as(
    user,
    `select public.save_kit($1, 'robot', 'Line follower kit', 'Everything for one robot',
       'line-follower', null, $2, 'small', 'LF-1', 'available', $3)`,
    [id, price, JSON.stringify(parts)]
  );

async function asLearner<T = Record<string, unknown>>(sql: string) {
  const claims = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: '11111111-1111-4111-8111-111111111111',
    sv: 1
  });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [SHOP]: 'shop@example.org',
    [EDITOR]: 'editor@example.org',
    [TEACHER]: 'teacher@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'shop_manager')`, [SHOP]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

describe('kits (migration 0127)', () => {
  it('a shop manager adds and changes a kit; each save is audited', async () => {
    await save(SHOP);
    await save(SHOP, 'line-follower-kit', [{ part: 'microbit', qty: 2 }], 50000);
    const [kit] = await t.as<{ price_cents: number; parts: unknown }>(
      SHOP,
      `select price_cents, parts from public.shop_kits_admin()`
    );
    expect(kit).toEqual({ price_cents: 50000, parts: [{ part: 'microbit', qty: 2 }] });
    const audit = await t.owner<{ action: string; before: unknown }>(
      `select action, before from public.audit_log where action = 'shop.kit_save' order by id`
    );
    expect(audit).toHaveLength(2);
    expect(audit[0]?.before).toBeNull();
    expect(audit[1]?.before).toMatchObject({ price_cents: 45000 });
  });

  it('only shop managers and owners change or see kits', async () => {
    await expect(save(EDITOR)).rejects.toThrow(/shop manager/);
    await expect(save(TEACHER)).rejects.toThrow(/shop manager/);
    await expect(t.as(EDITOR, `select * from public.shop_kits_admin()`)).rejects.toThrow(
      /shop manager/
    );
    await save(ROOT);
  });

  it('refuses bad parts lists, ids and prices', async () => {
    await expect(save(SHOP, 'k', [])).rejects.toThrow(/1 to 60 parts/);
    await expect(
      save(SHOP, 'k', [
        { part: 'microbit', qty: 1 },
        { part: 'microbit', qty: 2 }
      ])
    ).rejects.toThrow(/listed twice/);
    await expect(save(SHOP, 'k', [{ part: 'Bad Id', qty: 1 }])).rejects.toThrow();
    await expect(save(SHOP, 'k', [{ part: 'microbit', qty: 0 }])).rejects.toThrow();
    await expect(save(SHOP, 'Not An Id')).rejects.toThrow();
    await expect(save(SHOP, 'k', PARTS, 50)).rejects.toThrow();
    // A class kit says how many groups it serves; other kits don't.
    await expect(
      t.as(
        SHOP,
        `select public.save_kit('c', 'class', 'Class kit', null, null, null, 1000, 'large', null,
           'available', '[{"part":"microbit","qty":1}]')`
      )
    ).rejects.toThrow();
  });
});

describe('store settings (migration 0127)', () => {
  it('saves only the keys given, audited; refuses unknown keys and other people', async () => {
    await t.as(SHOP, `select public.save_shop_settings($1)`, [
      JSON.stringify({ vat_percent: 15, delivery_small_cents: 9900, vat_number: '4123456789' })
    ]);
    const [s] = await t.as<{ v: Record<string, unknown> }>(
      SHOP,
      `select public.shop_settings_view() as v`
    );
    expect(s?.v).toMatchObject({
      vat_percent: 15,
      delivery_small_cents: 9900,
      vat_number: '4123456789',
      quote_valid_days: 30,
      switch_on: false
    });
    await expect(
      t.as(SHOP, `select public.save_shop_settings($1)`, [JSON.stringify({ evil: 1 })])
    ).rejects.toThrow(/unknown setting/);
    await expect(
      t.as(SHOP, `select public.save_shop_settings($1)`, [JSON.stringify({ vat_number: '12' })])
    ).rejects.toThrow();
    await expect(
      t.as(TEACHER, `select public.save_shop_settings($1)`, [JSON.stringify({ vat_percent: 0 })])
    ).rejects.toThrow(/shop manager/);
    const audit = await t.owner(`select 1 from public.audit_log where action = 'shop.settings'`);
    expect(audit).toHaveLength(1);
  });
});

describe('the store (migration 0127)', () => {
  beforeEach(async () => {
    await save(SHOP);
    await t.as(SHOP, `select public.save_shop_settings($1)`, [
      JSON.stringify({ vat_percent: 15, delivery_small_cents: 9900 })
    ]);
  });

  it('lists nothing while the kit_store switch is off', async () => {
    expect(await t.anon(`select * from public.store_kits()`)).toEqual([]);
    expect(await t.as(TEACHER, `select * from public.store_kits()`)).toEqual([]);
  });

  it('with the switch on: prices from the server with VAT and delivery; never to learners', async () => {
    await t.as(ROOT, `select public.record_legal_signoff('kit_store', $1)`, [
      'Checkout wording signed off on 2026-12-08'
    ]);
    await t.as(ROOT, `select public.set_legal_switch('kit_store', true)`);
    const rows = await t.as<Record<string, unknown>>(
      TEACHER,
      `select id, price_cents, vat_cents, delivery_cents from public.store_kits()`
    );
    expect(rows).toEqual([
      { id: 'line-follower-kit', price_cents: 45000, vat_cents: 6750, delivery_cents: 9900 }
    ]);
    expect(await t.anon(`select id from public.store_kits()`)).toHaveLength(1);
    expect(await asLearner(`select * from public.store_kits()`)).toEqual([]);
    // Retired kits leave the store.
    await t.as(
      SHOP,
      `select public.save_kit('line-follower-kit', 'robot', 'Line follower kit', null, null, null,
         45000, 'small', null, 'retired', '[{"part":"microbit","qty":1}]')`
    );
    expect(await t.anon(`select id from public.store_kits()`)).toEqual([]);
  });
});
