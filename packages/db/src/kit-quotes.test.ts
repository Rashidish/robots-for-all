// Kit store KS-a3 (migration 0128): a signed-in adult asks for a quote; the database prices it
// from the kits and the store settings, gives it a reference and keeps the seller's details. No
// quote while the kit_store switch is off, none for a learner's session, and only the adult who
// asked (or a shop manager or owner) can open it.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SHOP = '00000000-0000-4000-8000-000000000002';
const TEACHER = '00000000-0000-4000-8000-000000000004';
const OTHER = '00000000-0000-4000-8000-000000000005';
const NOBODY = '00000000-0000-4000-8000-000000000006';
let t: TestDb;

const kit = (id: string, price: number, weight: string, status = 'available') =>
  t.as(
    SHOP,
    `select public.save_kit($1, 'robot', $1, null, null, null, $2, $3::public.kit_weight, null,
       $4::public.kit_status, '[{"part":"microbit","qty":1}]')`,
    [id, price, weight, status]
  );
const quote = (user: string, items: unknown) =>
  t.as<{ ref: string }>(user, `select public.create_quote($1) as ref`, [JSON.stringify(items)]);

async function switchOn() {
  await t.as(ROOT, `select public.record_legal_signoff('kit_store', $1)`, [
    'Checkout wording signed off on 2026-12-08'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('kit_store', true)`);
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [SHOP]: 'shop@example.org',
    [TEACHER]: 'teacher@example.org',
    [OTHER]: 'other@example.org',
    [NOBODY]: 'nobody@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'shop_manager')`, [SHOP]);
  for (const u of [TEACHER, OTHER]) await t.as(u, `select public.touch_adult()`);
  await t.as(SHOP, `select public.save_shop_settings($1)`, [
    JSON.stringify({
      vat_percent: 15,
      delivery_small_cents: 6000,
      delivery_large_cents: 12000,
      quote_valid_days: 30,
      company_name: 'Robots For All NPC',
      company_address: '1 Example Road, Durban',
      vat_number: '4123456789',
      bank_details: 'Example Bank, account 123456789'
    })
  ]);
  await kit('rhino-kit', 10000, 'small');
  await kit('class-kit', 50000, 'large');
  await kit('fan-kit', 9000, 'small', 'coming_soon');
});

describe('quotes (migration 0128)', () => {
  it('no quotes while the kit_store switch is off', async () => {
    await expect(quote(TEACHER, [{ kit: 'rhino-kit', qty: 1 }])).rejects.toThrow(/not open/);
  });

  it('an adult gets a quote priced by the server, with a reference and the seller', async () => {
    await switchOn();
    const [row] = await quote(TEACHER, [
      { kit: 'rhino-kit', qty: 2, price_cents: 1 },
      { kit: 'class-kit', qty: 1 }
    ]);
    expect(row?.ref).toMatch(/^Q-\d{4}-[A-HJ-NP-Z2-9]{6}$/);
    const [q] = await t.as<{ q: Record<string, unknown> }>(
      TEACHER,
      `select public.quote_view($1) as q`,
      [row?.ref.toLowerCase()]
    );
    expect(q?.q).toMatchObject({
      reference: row?.ref,
      subtotal_cents: 70000,
      vat_cents: 10500,
      delivery_cents: 12000,
      total_cents: 92500,
      lines: [
        { kit: 'rhino-kit', qty: 2, price_cents: 10000, vat_cents: 1500 },
        { kit: 'class-kit', qty: 1, price_cents: 50000, vat_cents: 7500 }
      ],
      seller: { company_name: 'Robots For All NPC', vat_number: '4123456789' }
    });
    expect(q?.q).not.toHaveProperty('adult');
    // Valid for the store's quote days.
    const [days] = await t.as<{ d: number }>(
      TEACHER,
      `select (valid_until - (now() at time zone 'Africa/Johannesburg')::date) as d
         from public.my_quotes()`
    );
    expect(days?.d).toBe(30);
    // A later price change doesn't change the quote.
    await kit('rhino-kit', 99900, 'small');
    const [again] = await t.as<{ total: number }>(
      TEACHER,
      `select (public.quote_view($1) ->> 'total_cents')::int as total`,
      [row?.ref]
    );
    expect(again?.total).toBe(92500);
  });

  it('only the adult who asked, or the shop, opens a quote', async () => {
    await switchOn();
    const [row] = await quote(TEACHER, [{ kit: 'rhino-kit', qty: 1 }]);
    const view = (u: string) =>
      t.as<{ q: unknown }>(u, `select public.quote_view($1) as q`, [row?.ref]);
    expect((await view(OTHER))[0]?.q).toBeNull();
    expect((await view(SHOP))[0]?.q).not.toBeNull();
    expect(await t.as(OTHER, `select * from public.my_quotes()`)).toEqual([]);
    expect(await t.as(SHOP, `select reference from public.shop_quotes_admin()`)).toEqual([
      { reference: row?.ref }
    ]);
    await expect(t.as(TEACHER, `select * from public.shop_quotes_admin()`)).rejects.toThrow(
      /shop manager/
    );
    await expect(t.anon(`select public.quote_view('Q-2026-AAAAAA')`)).rejects.toThrow();
    await expect(t.anon(`select * from public.quotes`)).rejects.toThrow();
    await expect(t.as(TEACHER, `select * from public.quotes`)).rejects.toThrow();
  });

  it('refuses learners, people without an adult account and bad carts', async () => {
    await switchOn();
    await expect(quote(NOBODY, [{ kit: 'rhino-kit', qty: 1 }])).rejects.toThrow(/adult/);
    const claims = JSON.stringify({
      role: 'authenticated',
      sub: TEACHER,
      kind: 'learner',
      learner_id: '11111111-1111-4111-8111-111111111111'
    });
    await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
    await t.db.exec('set role authenticated');
    try {
      await expect(
        t.db.query(`select public.create_quote('[{"kit":"rhino-kit","qty":1}]')`)
      ).rejects.toThrow(/adult/);
    } finally {
      await t.db.exec('reset role');
      await t.db.query(`select set_config('request.jwt.claims', '', false)`);
    }
    await expect(quote(TEACHER, [])).rejects.toThrow(/1 to 30/);
    await expect(quote(TEACHER, [{ kit: 'fan-kit', qty: 1 }])).rejects.toThrow(/not on sale/);
    await expect(quote(TEACHER, [{ kit: 'nope', qty: 1 }])).rejects.toThrow(/not on sale/);
    await expect(
      quote(TEACHER, [
        { kit: 'rhino-kit', qty: 1 },
        { kit: 'rhino-kit', qty: 2 }
      ])
    ).rejects.toThrow(/twice/);
    for (const qty of [0, 100, 1.5, '2'])
      await expect(quote(TEACHER, [{ kit: 'rhino-kit', qty }])).rejects.toThrow(/1 to 99/);
  });

  it('at most 20 quotes a day per adult', async () => {
    await switchOn();
    for (let i = 0; i < 20; i += 1) await quote(TEACHER, [{ kit: 'rhino-kit', qty: 1 }]);
    await expect(quote(TEACHER, [{ kit: 'rhino-kit', qty: 1 }])).rejects.toThrow(/too many/);
    await quote(OTHER, [{ kit: 'rhino-kit', qty: 1 }]);
  });
});
