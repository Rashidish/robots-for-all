// Ticket refunds, transfers and the organiser's dashboard (migration 0287; event builder EV-45,
// EV-49): the refund rule, per-seat refunds that free seats, automatic refunds when an event is
// cancelled, card refunds through the shop service, door refunds counted in the cash-up,
// transfers to a new holder, and the dashboard and payout lines.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const BUYER = '00000000-0000-4000-8000-000000000012';
const FRIEND = '00000000-0000-4000-8000-000000000013';
const SELLER = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let comp: string;
let paid: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

interface Order {
  reference: string;
  token: string;
}
interface View {
  seats_held: number;
  refund_block: string | null;
  refunds: { seats: number; amount_cents: number; method: string; status: string }[];
  passes: { pass: string; seat: number; holder: string | null }[];
}
const order = async (p: Record<string, unknown>) =>
  (
    await one(
      t.service<{ o: Order }>(`select public.ticket_order_create($1::jsonb) as o`, [
        JSON.stringify({ adult: true, name: 'Sam Buyer', email: 'sam@example.org', ...p })
      ])
    )
  ).o;
const payCard = async (o: Order, ref: string, amount: number) => {
  await t.service(`select public.ticket_payment_start($1, $2, 'test', $3)`, [
    o.reference,
    o.token,
    ref
  ]);
  await t.service(`select public.ticket_payment_result('test', $1, true, $2)`, [ref, amount]);
};
const view = async (o: Order) =>
  (
    await one(
      t.anon<{ v: View }>(`select public.ticket_order_by_link($1, $2) as v`, [o.reference, o.token])
    )
  ).v;
const left = async () =>
  (
    await one(
      t.anon<{ v: { id: string; left: number }[] }>(`select public.event_tickets($1) as v`, [comp])
    )
  ).v.find((x) => x.id === paid)?.left;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [BUYER]: 'sam@example.org',
    [FRIEND]: 'friend@example.org',
    [SELLER]: 'seller@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [BUYER, FRIEND, SELLER]) await t.as(u, `select public.touch_adult()`);
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      ROOT,
      `select public.save_official_competition(null, 'Rhino Run', 'A line race for everyone.',
         'robot_timed'::public.competition_format, null, array['4-6'], $1::timestamptz,
         $2::timestamptz, 1, 3, 3) as id`,
      [inDays(10), inDays(12)]
    )
  ));
  await t.as(ROOT, `select public.set_official_competition_status($1, 'open')`, [comp]);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key = 'event_payments'`
  );
  await t.as(ROOT, `select public.set_event_charges($1, true)`, [comp]);
  ({ id: paid } = await one(
    t.as<{ id: string }>(ROOT, `select public.save_ticket_type($1, null, $2::jsonb) as id`, [
      comp,
      JSON.stringify({ name: 'Seat', kind: 'paid', price_cents: 1000, capacity: 10 })
    ])
  ));
});

describe('ticket refunds', () => {
  it('follows the refund rule; refunds per seat free the seats and go back by card', async () => {
    const o = await order({ type: paid, seats: 3, method: 'card' });
    await payCard(o, 'test_pay00001', 3000);
    expect(await left()).toBe(7);
    // No refunds by default.
    expect((await view(o)).refund_block).toMatch(/no refunds/);
    const ask = `select public.request_ticket_refund($1, $2, $3) as v`;
    await expect(t.anon(ask, [o.reference, o.token, 1])).rejects.toThrow(/no refunds/);
    // Only the organiser sets the rule.
    const rule = `select public.set_refund_rule($1, $2, $3)`;
    await expect(t.as(BUYER, rule, [comp, 'until_days', 3])).rejects.toThrow(/only the organiser/);
    await t.as(ROOT, rule, [comp, 'until_days', 14]);
    expect((await view(o)).refund_block).toMatch(/closed/);
    await t.as(ROOT, rule, [comp, 'until_days', 3]);
    const now = await one(
      t.as<{ v: unknown }>(ROOT, `select public.event_refund_rule($1) as v`, [comp])
    );
    expect(now.v).toEqual({ rule: 'until_days', days: 3 });
    await expect(t.as(BUYER, `select public.event_refund_rule($1)`, [comp])).rejects.toThrow(
      /only the organiser/
    );
    // Wrong token: not found.
    await expect(t.anon(ask, [o.reference, 'nope', 1])).rejects.toThrow(/not found/);
    await expect(t.anon(ask, [o.reference, o.token, 4])).rejects.toThrow(/1 to 3/);
    const a = await one(t.anon<{ v: number }>(ask, [o.reference, o.token, 1]));
    expect(a.v).toBe(1000);
    let v = await view(o);
    expect(v.seats_held).toBe(2);
    expect(v.passes.map((p) => p.seat)).toEqual([1, 2]);
    expect(v.refunds).toMatchObject([{ seats: 1, method: 'provider', status: 'pending' }]);
    expect(await left()).toBe(8);
    // The shop service runs the card refund.
    const due = await one(
      t.service<{ v: { id: string; payment_ref: string; amount_cents: number }[] }>(
        `select public.ticket_refunds_due() as v`
      )
    );
    expect(due.v).toMatchObject([{ payment_ref: 'test_pay00001', amount_cents: 1000 }]);
    await t.service(`select public.ticket_refund_result($1, true, 'test_ref00001')`, [
      due.v[0]?.id
    ]);
    v = await view(o);
    expect(v.refunds[0]?.status).toBe('done');
    // The rest of the order: the remainder lands on the last seats.
    const b = await one(t.anon<{ v: number }>(ask, [o.reference, o.token, 2]));
    expect(b.v).toBe(2000);
    expect((await view(o)).refund_block).toMatch(/every seat/);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'tickets.refund%' order by id`
    );
    expect(audit.map((x) => x.action)).toEqual([
      'tickets.refund_rule',
      'tickets.refund_rule',
      'tickets.refund',
      'tickets.refund_result',
      'tickets.refund'
    ]);
  });

  it('a cancelled event refunds every paid order and cancels unpaid ones', async () => {
    const a = await order({ type: paid, seats: 2, method: 'card' });
    await payCard(a, 'test_pay00002', 2000);
    const b = await order({ type: paid, seats: 1, method: 'card' });
    await t.as(ROOT, `select public.set_official_competition_status($1, 'cancelled')`, [comp]);
    const va = await view(a);
    expect(va.seats_held).toBe(0);
    expect(va.passes).toEqual([]);
    expect(va.refunds).toMatchObject([
      { seats: 2, amount_cents: 2000, method: 'provider', status: 'pending' }
    ]);
    const vb = await one(
      t.anon<{ v: { status: string } }>(`select public.ticket_order_by_link($1, $2) as v`, [
        b.reference,
        b.token
      ])
    );
    expect(vb.v.status).toBe('cancelled');
    const reason = await t.owner<{ reason: string }>(`select reason from public.ticket_refunds`);
    expect(reason).toEqual([{ reason: 'event_cancelled' }]);
  });

  it('the organiser refunds any order; door cash refunds come out of the cash-up', async () => {
    const o = await order({ type: paid, seats: 2, method: 'card' });
    await payCard(o, 'test_pay00003', 2000);
    const r = `select public.organiser_refund($1, $2, $3) as v`;
    await expect(t.as(BUYER, r, [o.reference, 1, null])).rejects.toThrow(/not found/);
    expect((await one(t.as<{ v: number }>(ROOT, r, [o.reference, 1, 'Sick child']))).v).toBe(1000);
    // A cash sale at the door, refunded at the desk.
    await t.owner(`update public.competitions set event_day = true where id = $1`, [comp]);
    await t.owner(
      `insert into public.competition_judges (competition_id, user_id, roles)
       values ($1, $2, array['door_sales'])`,
      [comp, SELLER]
    );
    await t.as(SELLER, `select public.pass_volunteer_training('door_sales', array[2, 0, 1, 0])`);
    const [sale] = (
      await one(
        t.as<{ v: { reference: string }[] }>(
          SELLER,
          `select public.record_door_sales($1, $2::jsonb) as v`,
          [
            comp,
            JSON.stringify([
              { client_id: randomUUID(), type: paid, seats: 2, method: 'cash', desk: 'Gate 1' }
            ])
          ]
        )
      )
    ).v;
    const dr = `select public.door_refund($1, $2, $3, 'Gate 1', null) as v`;
    await expect(t.as(SELLER, dr, [comp, o.reference, 1])).rejects.toThrow(/bought at the door/);
    expect((await one(t.as<{ v: number }>(SELLER, dr, [comp, sale?.reference, 1]))).v).toBe(1000);
    const cu = await one(
      t.as<{ v: { figures: Record<string, number> } }>(
        SELLER,
        `select public.my_door_cashup($1, 'Gate 1', null) as v`,
        [comp]
      )
    );
    expect(cu.v.figures).toMatchObject({
      cash_cents: 2000,
      cash_refund_cents: 1000,
      expected_cash_cents: 1000
    });
    // The buyer can't refund a door ticket online.
    await t.as(ROOT, `select public.set_refund_rule($1, 'before_start', null)`, [comp]);
    const tok = await one(
      t.owner<{ token: string }>(`select token from public.ticket_orders where reference = $1`, [
        sale?.reference
      ])
    );
    await expect(
      t.anon(`select public.request_ticket_refund($1, $2, 1)`, [sale?.reference, tok.token])
    ).rejects.toThrow(/refunded at the door/);
    // The organiser's dashboard and payout lines.
    const d = await one(
      t.as<{
        v: {
          types: { sold: number; refunded: number }[];
          money: Record<string, number>;
          door_sales: number;
          refunds: { method: string; status: string }[];
        };
      }>(ROOT, `select public.event_ticket_dashboard($1) as v`, [comp])
    );
    expect(d.v.types).toMatchObject([{ sold: 4, refunded: 2 }]);
    expect(d.v.money).toMatchObject({
      card: 2000,
      cash: 2000,
      refunded: 1000,
      refunds_pending: 1000
    });
    expect(d.v.door_sales).toBe(1);
    await expect(t.as(BUYER, `select public.event_ticket_dashboard($1)`, [comp])).rejects.toThrow(
      /only the organiser/
    );
    const lines = await one(
      t.as<{ v: { line: string; gross_cents: number }[] }>(
        ROOT,
        `select public.event_payout_lines($1) as v`,
        [comp]
      )
    );
    expect(lines.v.filter((x) => x.line === 'refund').map((x) => x.gross_cents)).toEqual([
      -1000, -1000
    ]);
    // A card refund can't be marked done by hand.
    const pending = await one(
      t.owner<{ id: string }>(`select id from public.ticket_refunds where status = 'pending'`)
    );
    await expect(
      t.as(ROOT, `select public.mark_ticket_refund_done($1, null)`, [pending.id])
    ).rejects.toThrow(/payment provider/);
  });

  it('a seat transfers to a new holder, who can add it to their account', async () => {
    const o = await order({ type: paid, seats: 2, method: 'card' });
    await payCard(o, 'test_pay00004', 2000);
    const before = await view(o);
    const tr = `select public.transfer_ticket($1, $2, $3, $4) as v`;
    await expect(t.anon(tr, [o.reference, o.token, 3, 'Thandi'])).rejects.toThrow(/no such seat/);
    await expect(t.anon(tr, [o.reference, o.token, 2, 'T'])).rejects.toThrow(/new holder/);
    const x = await one(
      t.anon<{ v: { id: string; token: string } }>(tr, [o.reference, o.token, 2, 'Thandi'])
    );
    const after = await view(o);
    expect(after.passes.find((p) => p.seat === 2)).toMatchObject({ holder: 'Thandi' });
    expect(after.passes.find((p) => p.seat === 2)?.pass).not.toBe(
      before.passes.find((p) => p.seat === 2)?.pass
    );
    const tv = await one(
      t.anon<{ v: { holder: string; pass: { seat: number } } }>(
        `select public.ticket_transfer_view($1, $2) as v`,
        [x.v.id, x.v.token]
      )
    );
    expect(tv.v).toMatchObject({ holder: 'Thandi', pass: { seat: 2 } });
    const wrong = await one(
      t.anon<{ v: unknown }>(`select public.ticket_transfer_view($1, 'nope') as v`, [x.v.id])
    );
    expect(wrong.v).toBeNull();
    await t.as(FRIEND, `select public.claim_ticket_transfer($1, $2)`, [x.v.id, x.v.token]);
    const owned = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.event_passes
        where user_id = $1 and kind = 'ticket' and cancelled_at is null`,
      [FRIEND]
    );
    expect(owned).toEqual([{ n: 1 }]);
    await expect(
      t.as(FRIEND, `select public.claim_ticket_transfer($1, $2)`, [x.v.id, x.v.token])
    ).rejects.toThrow(/can't be added/);
  });
});
