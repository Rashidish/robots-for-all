// Hosts' checkouts, webhooks and refunds through their own keys (migration 0524; event builder
// EV-PAY-f2, EV-76, EV-77): the shop service gets a host's sealed keys only for an order that pays
// that host, a webhook checked with one host's keys records only that host's orders, PayFast's own
// payment id is kept for refunds, and payout statements read the same on both providers.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const CO = '00000000-0000-4000-8000-000000000032';
const CIPHER = 'Q2lwaGVydGV4dEJ5VGhlU2hvcA==';
const IV = 'AAAAAAAAAAAAAAAA';
let t: TestDb;
let comp: string;
let leadOrg: string;
let coOrg: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const org = async (name: string, admin: string) => {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('organiser', $1, 'Gauteng', now(), 'official_email') returning id`,
      [name]
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [id, admin]
  );
  return id;
};
const account = async (o: string, provider: string, ref: string) => {
  await t.as(ROOT, `select public.set_organiser_pay_account($1, $2, $3, false)`, [
    o,
    provider,
    ref
  ]);
  await t.owner(
    `insert into public.host_pay_keys (organisation_id, ciphertext, iv) values ($1, $2, $3)`,
    [o, CIPHER, IV]
  );
  await t.owner(
    `insert into public.host_seller_details (organisation_id, trading_name, email)
     values ($1, 'Seller', 'sales@example.org') on conflict do nothing`,
    [o]
  );
};
const saveType = async (p: Record<string, unknown>) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_ticket_type($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify(p)
      ])
    )
  ).id;
const buy = async (type: string) =>
  (
    await one(
      t.service<{ o: { reference: string; token: string; total_cents: number } }>(
        `select public.ticket_order_create($1::jsonb) as o`,
        [
          JSON.stringify({
            type,
            seats: 1,
            method: 'card',
            adult: true,
            name: 'Sam Buyer',
            email: 'sam@example.org'
          })
        ]
      )
    )
  ).o;
const start = (o: { reference: string; token: string }, provider: string, ref: string) =>
  t.service(`select public.ticket_payment_start($1, $2, $3, $4)`, [
    o.reference,
    o.token,
    provider,
    ref
  ]);
const result = async (
  host: string,
  provider: string,
  ref: string,
  payment: string | null = null,
  amount = 5000
) =>
  (
    await one(
      t.service<{ s: string | null }>(
        `select public.shop_host_payment_result($1, $2, $3, true, $4, $5) as s`,
        [host, provider, ref, amount, payment]
      )
    )
  ).s;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [CO]: 'co@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, CO]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key in ('guest_teams', 'event_payments', 'event_payments_external')`
  );
  leadOrg = await org('Robot League SA', LEAD);
  coOrg = await org('Maker Trust', CO);
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [leadOrg]
    )
  ));
  await t.owner(
    `insert into public.event_cohosts (competition_id, organisation_id, status, joined_at)
     values ($1, $2, 'joined', now())`,
    [comp, coOrg]
  );
  await account(leadOrg, 'payfast', '10000100');
  await account(coOrg, 'paystack', `pk_test_${'b'.repeat(30)}`);
});

describe('hosts’ checkouts through their own keys', () => {
  it('the shop service gets the keys of the host the order pays, with the email and event', async () => {
    const lead = await saveType({ name: 'Seat', kind: 'paid', price_cents: 5000, capacity: 20 });
    const o = await buy(lead);
    const host = await one(
      t.service<{ h: Record<string, unknown> }>(`select public.shop_order_host($1) as h`, [
        o.reference.toLowerCase()
      ])
    );
    expect(host.h).toEqual({
      organisation: leadOrg,
      provider: 'payfast',
      account: '10000100',
      ciphertext: CIPHER,
      iv: IV,
      key_version: 1,
      email: 'sam@example.org',
      item: 'League Day'
    });
    // Never to anyone signed in.
    await expect(t.as(LEAD, `select public.shop_order_host($1)`, [o.reference])).rejects.toThrow(
      /permission denied/
    );
    await expect(
      t.as(LEAD, `select public.shop_host_payment_result($1, 'payfast', 'pf_x', true, 1, null)`, [
        leadOrg
      ])
    ).rejects.toThrow(/permission denied/);
    // No keys, nothing: the host removed its account.
    await t.owner(`delete from public.host_pay_keys where organisation_id = $1`, [leadOrg]);
    const none = await one(
      t.service<{ h: unknown }>(`select public.shop_order_host($1) as h`, [o.reference])
    );
    expect(none.h).toBeNull();
    expect(
      (await one(t.service<{ h: unknown }>(`select public.shop_order_host('T-2026-ZZZZZZ') as h`)))
        .h
    ).toBeNull();
  });

  it('a webhook records only its own host’s orders and keeps PayFast’s payment id', async () => {
    const lead = await saveType({ name: 'Seat', kind: 'paid', price_cents: 5000, capacity: 20 });
    const o = await buy(lead);
    await start(o, 'payfast', 'pf_11111111-1111-4111-8111-111111111111');
    // The co-host's keys can't mark the lead host's order paid.
    await expect(
      result(coOrg, 'payfast', 'pf_11111111-1111-4111-8111-111111111111', '1089250')
    ).rejects.toThrow(/not for this account/);
    // A wrong amount is refused as before; an unknown payment is null.
    await expect(
      result(leadOrg, 'payfast', 'pf_11111111-1111-4111-8111-111111111111', '1089250', 4999)
    ).rejects.toThrow(/does not match/);
    expect(await result(leadOrg, 'payfast', 'pf_unknown_0000')).toBeNull();
    expect(
      await result(leadOrg, 'payfast', 'pf_11111111-1111-4111-8111-111111111111', '1089250')
    ).toBe('paid');
    const pay = await one(
      t.owner<{ payment_ref: string; status: string }>(
        `select payment_ref, status::text from public.ticket_payments`
      )
    );
    expect(pay).toEqual({ payment_ref: '1089250', status: 'succeeded' });
    // A refund goes back through PayFast's own payment id.
    await t.owner(
      `insert into public.ticket_refunds (order_id, competition_id, seats, amount_cents, reason, method)
       select id, competition_id, 1, 5000, 'organiser', 'provider' from public.ticket_orders`
    );
    const due = await one(
      t.service<{ d: Record<string, unknown>[] }>(`select public.ticket_refunds_due() as d`)
    );
    expect(due.d[0]).toMatchObject({ provider: 'payfast', payment_ref: '1089250', payee: leadOrg });
  });

  it('payout statements read the same for a PayFast host and a Paystack host', async () => {
    const paid = { kind: 'paid', price_cents: 5000, capacity: 20 };
    const leadType = await saveType({ name: 'Lead seat', ...paid });
    const coType = await saveType({ name: 'Partner seat', host: coOrg, ...paid });
    const a = await buy(leadType);
    const b = await buy(coType);
    await start(a, 'payfast', 'pf_aaaaaaaa-1111-4111-8111-111111111111');
    await start(b, 'paystack', 'ps_bbbbbbbb-1111-4111-8111-111111111111');
    expect(
      await result(leadOrg, 'payfast', 'pf_aaaaaaaa-1111-4111-8111-111111111111', '1089250')
    ).toBe('paid');
    expect(await result(coOrg, 'paystack', 'ps_bbbbbbbb-1111-4111-8111-111111111111')).toBe('paid');
    const leadLines = await one(
      t.as<{ v: unknown }>(LEAD, `select public.event_payout_lines($1) as v`, [comp])
    );
    const coLines = await one(
      t.as<{ v: unknown }>(CO, `select public.cohost_payout_lines($1, $2) as v`, [comp, coOrg])
    );
    const shape = (v: unknown) =>
      JSON.stringify(v, (_k, x: unknown) =>
        typeof x === 'string' && /^(T-|pf_|ps_|\d{4}-)/.test(x) ? '·' : x
      )
        .replace(/Lead seat|Partner seat/g, 'Seat')
        .replace(/"[0-9a-f-]{36}"/g, '"·"');
    expect(leadLines.v).toHaveLength(1);
    expect(leadLines.v).toEqual([expect.objectContaining({ gross_cents: 5000, method: 'card' })]);
    expect(JSON.stringify(leadLines.v)).not.toMatch(/payfast|1089250/);
    expect(shape(leadLines.v)).toBe(shape(coLines.v));
  });
});
