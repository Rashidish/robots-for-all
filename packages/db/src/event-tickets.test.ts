// Event tickets (migration 0284; event builder EV-39, EV-41, EV-42, EV-46, EV-48): ticket types,
// orders through the shop service, tickets as passes, early-bird prices and booking fees, the
// waiting list, invoice bookings, complimentary and sponsored tickets, and where the money goes.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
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

interface Order {
  reference: string;
  token: string;
  status: string;
  total_cents: number;
  fee_cents: number;
  fee_by: string;
  payee: { provider: string; account: string } | null;
}
const order = async (p: Record<string, unknown>) =>
  (
    await one(
      t.service<{ o: Order }>(`select public.ticket_order_create($1::jsonb) as o`, [
        JSON.stringify({ adult: true, name: 'Sam Buyer', email: 'sam@example.org', ...p })
      ])
    )
  ).o;
const saveType = async (who: string, c: string, p: Record<string, unknown>) =>
  (
    await one(
      t.as<{ id: string }>(who, `select public.save_ticket_type($1, null, $2::jsonb) as id`, [
        c,
        JSON.stringify(p)
      ])
    )
  ).id;
const pay = async (o: Order, ref: string, amount: number) => {
  await t.service(`select public.ticket_payment_start($1, $2, 'test', $3)`, [
    o.reference,
    o.token,
    ref
  ]);
  return (
    await one(
      t.service<{ s: string }>(`select public.ticket_payment_result('test', $1, true, $2) as s`, [
        ref,
        amount
      ])
    )
  ).s;
};
const byLink = async (o: Order) =>
  (
    await one(
      t.anon<{ v: { status: string; passes: { pass: string; secret: string; ticket: string }[] } }>(
        `select public.ticket_order_by_link($1, $2) as v`,
        [o.reference, o.token]
      )
    )
  ).v;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [BUYER]: 'sam@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, BUYER, STRANGER]) await t.as(u, `select public.touch_adult()`);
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

describe('event tickets', () => {
  it('free tickets need no switch; every seat is a pass that joins the buyer on sign-in', async () => {
    await expect(
      saveType(ROOT, comp, { name: 'Spectator', kind: 'paid', price_cents: 5000, capacity: 50 })
    ).rejects.toThrow(/not open yet/);
    const type = await saveType(ROOT, comp, { name: 'Spectator', kind: 'free', capacity: 50 });
    const list = await one(
      t.anon<{ v: { id: string; left: number; on_sale: boolean }[] }>(
        `select public.event_tickets($1) as v`,
        [comp]
      )
    );
    expect(list.v).toMatchObject([{ id: type, left: 50, on_sale: true }]);
    await expect(order({ type, seats: 2, method: 'free', adult: false })).rejects.toThrow(/adults/);
    await expect(order({ type, seats: 11, method: 'free' })).rejects.toThrow(/1 to 10/);
    const o = await order({ type, seats: 3, method: 'free' });
    expect(o).toMatchObject({ status: 'paid', total_cents: 0 });
    const view = await byLink(o);
    expect(view.passes).toHaveLength(3);
    expect(view.passes[0]).toMatchObject({ ticket: 'Spectator' });
    expect(view.passes[0]?.secret).toMatch(/^[A-Za-z0-9_=-]+$/);
    // Wrong token: nothing.
    const none = await one(
      t.anon<{ v: unknown }>(`select public.ticket_order_by_link($1, 'nope') as v`, [o.reference])
    );
    expect(none.v).toBeNull();
    // Signing in with that email adds the order and its passes to the account.
    const mine = await one(
      t.as<{ v: { reference: string }[] }>(BUYER, `select public.my_ticket_orders() as v`)
    );
    expect(mine.v.map((x) => x.reference)).toEqual([o.reference]);
    const owned = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.event_passes where kind = 'ticket' and user_id = $1`,
      [BUYER]
    );
    expect(owned[0]?.n).toBe(3);
    const strangers = await one(
      t.as<{ v: unknown[] }>(STRANGER, `select public.my_ticket_orders() as v`)
    );
    expect(strangers.v).toEqual([]);
  });

  it('paid tickets: our own events charge only when allowed; early-bird price, booking fee, verified payment', async () => {
    await sw('event_payments');
    await expect(
      saveType(ROOT, comp, { name: 'Entry', kind: 'paid', price_cents: 10000, capacity: 10 })
    ).rejects.toThrow(/free unless the back office/);
    await expect(t.as(LEAD, `select public.set_event_charges($1, true)`, [comp])).rejects.toThrow(
      /competition manager/
    );
    await t.as(ROOT, `select public.set_event_charges($1, true)`, [comp]);
    await t.as(ROOT, `select public.set_ticket_fee('official', 500, 0)`);
    const type = await saveType(ROOT, comp, {
      name: 'Entry',
      kind: 'paid',
      price_cents: 10000,
      early_price_cents: 8000,
      early_until: inDays(2),
      capacity: 10
    });
    await expect(order({ type, seats: 2, method: 'free' })).rejects.toThrow(/card or invoice/);
    const o = await order({ type, seats: 2, method: 'card' });
    expect(o).toMatchObject({ status: 'awaiting_payment', total_cents: 17000, fee_cents: 1000 });
    expect(o.fee_by).toBe('ours');
    expect(o.payee).toBeNull();
    expect((await byLink(o)).passes).toHaveLength(0);
    // Paying the wrong amount doesn't count.
    await t.service(`select public.ticket_payment_start($1, $2, 'test', 'test_abcdefgh')`, [
      o.reference,
      o.token
    ]);
    await expect(
      t.service(`select public.ticket_payment_result('test', 'test_abcdefgh', true, 100)`)
    ).rejects.toThrow(/does not match/);
    const s = await one(
      t.service<{ s: string }>(
        `select public.ticket_payment_result('test', 'test_abcdefgh', true, 17000) as s`
      )
    );
    expect(s.s).toBe('paid');
    expect((await byLink(o)).passes).toHaveLength(2);
    // Not a ticket payment: null, so the shop service tries kit orders instead.
    const other = await one(
      t.service<{ s: string | null }>(
        `select public.ticket_payment_result('test', 'test_unknown1', true, 1) as s`
      )
    );
    expect(other.s).toBeNull();
    // The organiser pays the fee: the buyer pays the ticket price only.
    await t.as(ROOT, `select public.set_ticket_fee_payer($1, 'organiser')`, [comp]);
    const o2 = await order({ type, seats: 1, method: 'card' });
    expect(o2).toMatchObject({ total_cents: 8000, fee_cents: 500 });
    expect(await pay(o2, 'test_second01', 8000)).toBe('paid');
    // Switching the legal switch off stops paying at once.
    const o3 = await order({ type, seats: 1, method: 'card' });
    await t.owner(`update public.legal_switches set is_on = false where key = 'event_payments'`);
    await expect(
      t.service(`select public.ticket_payment_start($1, $2, 'test', 'test_third001')`, [
        o3.reference,
        o3.token
      ])
    ).rejects.toThrow(/not open/);
    const audit = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'tickets.paid'`
    );
    expect(audit[0]?.n).toBe(2);
  });

  it('capacity, sold out and the waiting list in turn', async () => {
    const type = await saveType(ROOT, comp, { name: 'Seat', kind: 'free', capacity: 3 });
    await order({ type, seats: 2, method: 'free' });
    await expect(order({ type, seats: 2, method: 'free' })).rejects.toThrow(/sold out/);
    const join = (email: string, seats: number) =>
      one(
        t.service<{ w: { id: string; token: string; offered: boolean } }>(
          `select public.ticket_waitlist_join($1::jsonb) as w`,
          [JSON.stringify({ type, seats, name: 'Waiting Person', email, adult: true })]
        )
      );
    const a = (await join('a@example.org', 2)).w;
    const b = (await join('b@example.org', 1)).w;
    // One seat is free, but A (first in turn) wants two: nobody is offered yet.
    expect(a.offered).toBe(false);
    expect(b.offered).toBe(false);
    // The organiser adds a seat: A is offered both.
    await t.as(ROOT, `select public.save_ticket_type($1, $2, $3::jsonb)`, [
      comp,
      type,
      JSON.stringify({ name: 'Seat', kind: 'free', capacity: 4 })
    ]);
    const place = await one(
      t.anon<{ v: { offer_until: string | null; ahead: number } }>(
        `select public.my_waitlist_place($1, $2) as v`,
        [a.id, a.token]
      )
    );
    expect(place.v.offer_until).not.toBeNull();
    // The held seats count as taken.
    await expect(order({ type, seats: 1, method: 'free' })).rejects.toThrow(/sold out/);
    const taken = await order({
      type,
      seats: 1,
      method: 'free',
      email: 'a@example.org',
      waitlist: a.id,
      waitlist_token: a.token
    });
    expect((await byLink(taken)).passes).toHaveLength(2);
    // An offer that ran out loses its turn.
    await t.owner(
      `update public.ticket_waitlist set offered_at = now(), offer_until = now() - interval '1 minute' where id = $1`,
      [b.id]
    );
    await t.as(ROOT, `select public.event_ticket_orders($1)`, [comp]);
    const gone = await one(
      t.anon<{ v: { done: boolean } }>(`select public.my_waitlist_place($1, $2) as v`, [
        b.id,
        b.token
      ])
    );
    expect(gone.v.done).toBe(true);
  });

  it('card holds run out; a cancelled order frees its seats for the waiting list', async () => {
    await sw('event_payments');
    await t.as(ROOT, `select public.set_event_charges($1, true)`, [comp]);
    const type = await saveType(ROOT, comp, {
      name: 'Entry',
      kind: 'paid',
      price_cents: 5000,
      capacity: 2
    });
    const o = await order({ type, seats: 2, method: 'card' });
    await expect(order({ type, seats: 1, method: 'card' })).rejects.toThrow(/sold out/);
    const w = (
      await one(
        t.service<{ w: { id: string; token: string; offered: boolean } }>(
          `select public.ticket_waitlist_join($1::jsonb) as w`,
          [
            JSON.stringify({
              type,
              seats: 1,
              name: 'Next Person',
              email: 'n@example.org',
              adult: true
            })
          ]
        )
      )
    ).w;
    expect(w.offered).toBe(false);
    await expect(
      t.anon(`select public.cancel_ticket_order($1, null)`, [o.reference])
    ).rejects.toThrow(/not found/);
    await t.anon(`select public.cancel_ticket_order($1, $2)`, [o.reference, o.token]);
    const place = await one(
      t.anon<{ v: { offer_until: string | null } }>(
        `select public.my_waitlist_place($1, $2) as v`,
        [w.id, w.token]
      )
    );
    expect(place.v.offer_until).not.toBeNull();
    // A card hold that ran out frees its seats too.
    const o2 = await order({ type, seats: 1, method: 'card' });
    await t.owner(
      `update public.ticket_orders set expires_at = now() - interval '1 minute' where reference = $1`,
      [o2.reference]
    );
    await expect(
      t.service(`select public.ticket_payment_start($1, $2, 'test', 'test_late0001')`, [
        o2.reference,
        o2.token
      ])
    ).rejects.toThrow(/ran out/);
    await order({ type, seats: 1, method: 'card', email: 'other@example.org' });
  });

  it('invoice bookings, complimentary and sponsored tickets', async () => {
    await sw('event_payments');
    await t.as(ROOT, `select public.set_event_charges($1, true)`, [comp]);
    const type = await saveType(ROOT, comp, {
      name: 'School group',
      kind: 'paid',
      price_cents: 2000,
      capacity: 40,
      max_per_order: 30,
      allow_invoice: true,
      sponsorable: true
    });
    await expect(order({ type, seats: 20, method: 'invoice' })).rejects.toThrow(/signed-in adults/);
    const inv = await order({ type, seats: 20, method: 'invoice', user: BUYER });
    expect(inv).toMatchObject({ status: 'awaiting_payment', total_cents: 40000 });
    await expect(
      t.as(STRANGER, `select public.mark_ticket_invoice_paid($1)`, [inv.reference])
    ).rejects.toThrow(/organiser/);
    await t.as(ROOT, `select public.mark_ticket_invoice_paid($1)`, [inv.reference]);
    expect((await byLink(inv)).passes).toHaveLength(20);
    // A sponsor pays for 3 seats: no passes for the sponsor, 3 in the pool.
    const sp = await order({ type, seats: 3, method: 'card', sponsor: true });
    expect(await pay(sp, 'test_sponsor1', 6000)).toBe('paid');
    expect((await byLink(sp)).passes).toHaveLength(0);
    const given = await one(
      t.as<{ v: Order }>(
        ROOT,
        `select public.give_tickets($1, 2, 'A Learner''s Parent', 'parent@example.org', true) as v`,
        [type]
      )
    );
    expect((await byLink(given.v)).passes).toHaveLength(2);
    await expect(
      t.as(ROOT, `select public.give_tickets($1, 2, 'Another Parent', 'p2@example.org', true)`, [
        type
      ])
    ).rejects.toThrow(/not enough sponsored/);
    // Complimentary tickets come from a complimentary type, given by the organiser only.
    const vip = await saveType(ROOT, comp, {
      name: 'Judges and VIPs',
      kind: 'complimentary',
      capacity: 5
    });
    const list = await one(
      t.anon<{ v: { id: string }[] }>(`select public.event_tickets($1) as v`, [comp])
    );
    expect(list.v.map((x) => x.id)).not.toContain(vip);
    await expect(order({ type: vip, seats: 1, method: 'free' })).rejects.toThrow(/not on sale/);
    await expect(
      t.as(STRANGER, `select public.give_tickets($1, 1, 'Vip Person', 'vip@example.org', false)`, [
        vip
      ])
    ).rejects.toThrow(/organiser/);
    await t.as(ROOT, `select public.give_tickets($1, 1, 'Vip Person', 'vip@example.org', false)`, [
      vip
    ]);
    const setup = await one(
      t.as<{ v: { types: { name: string; left: number; sponsored_left: number }[] } }>(
        ROOT,
        `select public.event_ticket_setup($1) as v`,
        [comp]
      )
    );
    expect(setup.v.types).toMatchObject([
      { name: 'School group', left: 18, sponsored_left: 1 },
      { name: 'Judges and VIPs', left: 4 }
    ]);
  });

  it('outside organisers: money to their own account; schools and classes stay free', async () => {
    await sw('event_payments');
    await sw('guest_teams');
    const org = await one(
      t.owner<{ id: string }>(
        `insert into public.organisations (kind, name, province, verified_at, verified_route)
         values ('organiser', 'Robot League SA', 'Gauteng', now(), 'official_email') returning id`
      )
    );
    const ext = await one(
      t.owner<{ id: string }>(
        `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
           closes_at, invite_code, status, visibility)
         values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
           now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
        [org.id]
      )
    );
    const block = async () =>
      (
        await one(
          t.owner<{ b: string | null }>(`select public.ticket_charge_block($1) as b`, [ext.id])
        )
      ).b;
    expect(await block()).toMatch(/outside organisers/);
    await sw('event_payments_external');
    expect(await block()).toMatch(/link your payment account/);
    await expect(
      t.as(LEAD, `select public.set_organiser_pay_account($1, 'test', 'acct_league1', false)`, [
        org.id
      ])
    ).rejects.toThrow(/owner/);
    // EV-PAY-a (migration 0470): never a split payment, and only a known provider.
    await expect(
      t.as(ROOT, `select public.set_organiser_pay_account($1, 'test', 'acct_league1', true)`, [
        org.id
      ])
    ).rejects.toThrow(/never split/);
    await expect(
      t.as(ROOT, `select public.set_organiser_pay_account($1, 'nopay', 'acct_league1', false)`, [
        org.id
      ])
    ).rejects.toThrow(/PayFast or Paystack/);
    await t.as(ROOT, `select public.set_organiser_pay_account($1, 'test', 'acct_league1', false)`, [
      org.id
    ]);
    // EV-PAY-e2: and its seller details (migration 0511).
    expect(await block()).toMatch(/add your seller details/);
    await t.owner(
      `insert into public.host_seller_details (organisation_id, trading_name, email)
       values ($1, 'League SA', 'sales@example.org')`,
      [org.id]
    );
    expect(await block()).toBeNull();
    // Our booking fee for organisers is never taken from the buyer; the host's own fee is.
    await t.owner(
      `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
      [org.id, LEAD]
    );
    await t.as(ROOT, `select public.set_ticket_fee('organiser', 0, 500)`);
    await expect(
      t.as(LEAD, `select public.set_ticket_fee_payer($1, 'organiser')`, [ext.id])
    ).rejects.toThrow(/buyer pays/);
    await expect(
      t.as(STRANGER, `select public.set_host_booking_fee($1, 300)`, [ext.id])
    ).rejects.toThrow(/organiser/);
    await expect(
      t.as(LEAD, `select public.set_host_booking_fee($1, 50001)`, [ext.id])
    ).rejects.toThrow(/R0 to R500/);
    await t.as(LEAD, `select public.set_host_booking_fee($1, 300)`, [ext.id]);
    const type = await one(
      t.owner<{ id: string }>(
        `insert into public.ticket_types (competition_id, name, kind, price_cents, capacity)
         values ($1, 'Spectator', 'paid', 6000, 100) returning id`,
        [ext.id]
      )
    );
    const o = await order({ type: type.id, seats: 1, method: 'card' });
    expect(o).toMatchObject({ total_cents: 6300, fee_cents: 300, fee_by: 'host' });
    expect(o.payee).toEqual({ provider: 'test', account: 'acct_league1' });
    // The host's own fee is the host's on the payout statement.
    const lines = await one(
      t.as<{ v: { fee_by: string; net_cents: number }[] }>(
        LEAD,
        `select public.event_payout_lines($1) as v`,
        [ext.id]
      )
    );
    expect(lines.v).toEqual([]);
    // A provider switched off for organisers: free tickets only, and no checkout starts.
    await expect(
      t.as(LEAD, `select public.set_payment_provider('test', false, '{}')`)
    ).rejects.toThrow(/owner/);
    await t.as(ROOT, `select public.set_payment_provider('test', true, '{organiser}')`);
    expect(await block()).toMatch(/provider is switched off/);
    await expect(
      t.service(`select public.ticket_payment_start($1, $2, 'test', 'test_ref_off')`, [
        o.reference,
        o.token
      ])
    ).rejects.toThrow(/not open|switched off/);
    await t.as(ROOT, `select public.set_payment_provider('test', true, '{}')`);
    expect(await block()).toBeNull();
    await t.service(`select public.ticket_payment_start($1, $2, 'test', 'test_ref_on')`, [
      o.reference,
      o.token
    ]);
    await t.service(`select public.ticket_payment_result('test', 'test_ref_on', true, 6300)`);
    const paid = await one(
      t.as<{ v: { fee_by: string; gross_cents: number; net_cents: number }[] }>(
        LEAD,
        `select public.event_payout_lines($1) as v`,
        [ext.id]
      )
    );
    expect(paid.v).toMatchObject([{ fee_by: 'host', gross_cents: 6300, net_cents: 6300 }]);
    // A club's event stays free.
    const school = await one(
      t.owner<{ id: string }>(
        `insert into public.organisations (kind, name, province) values ('club', 'Sunrise Robot Club', 'Gauteng') returning id`
      )
    );
    await t.owner(`update public.competitions set organisation_id = $1 where id = $2`, [
      school.id,
      ext.id
    ]);
    expect(await block()).toMatch(/schools, clubs and families/);
    const bo = await one(
      t.as<{ v: { fees: unknown[]; accounts: unknown[] } }>(
        ROOT,
        `select public.ticket_back_office() as v`
      )
    );
    expect(bo.v.fees).toHaveLength(1);
    expect(bo.v.accounts).toHaveLength(1);
    expect((bo.v as unknown as { providers: { id: string }[] }).providers.map((p) => p.id)).toEqual(
      ['payfast', 'paystack', 'test']
    );
    // Migration 0285: the event organisers and foundations, and our own events.
    expect((bo.v as unknown as { organisers: { name: string }[] }).organisers).toMatchObject([
      { name: 'Robot League SA' }
    ]);
    expect(
      (bo.v as unknown as { official: { name: string; charges_allowed: boolean }[] }).official
    ).toMatchObject([{ name: 'Rhino Run', charges_allowed: false }]);
    await expect(t.as(STRANGER, `select public.ticket_back_office()`)).rejects.toThrow(/owner/);
  });
});
