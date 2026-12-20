// Door sales and cash-up (migration 0286; event builder EV-43, EV-44): the door sales role and its
// training, free and paid walk-in tickets (cash, card machine, pay by link), sales sent later from
// an offline phone kept once, buyers checked in as they come through the door, cash entries and
// the cash-up per desk and person with differences explained, and the organiser's view.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SELLER = '00000000-0000-4000-8000-000000000021';
const JUDGE = '00000000-0000-4000-8000-000000000022';
let t: TestDb;
let comp: string;
let free: string;
let paid: string;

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

interface Sale {
  client_id: string;
  reference?: string;
  token?: string;
  status?: string;
  total_cents?: number;
  passes?: { pass: string }[];
  over_capacity?: boolean;
  error?: string;
}
const sell = async (who: string, sales: Record<string, unknown>[]) =>
  (
    await one(
      t.as<{ v: Sale[] }>(who, `select public.record_door_sales($1, $2::jsonb) as v`, [
        comp,
        JSON.stringify(sales)
      ])
    )
  ).v;
const sale = (p: Record<string, unknown>) => ({
  client_id: randomUUID(),
  seats: 1,
  desk: 'Gate 1',
  ...p
});
const cashup = async (who: string) =>
  (
    await one(
      t.as<{
        v: { figures: Record<string, number>; cashup: { counted_cents: number } | null };
      }>(who, `select public.my_door_cashup($1, 'Gate 1', null) as v`, [comp])
    )
  ).v;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [SELLER]: 'seller@example.org',
    [JUDGE]: 'judge@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [SELLER, JUDGE]) await t.as(u, `select public.touch_adult()`);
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
  // Our own event's day and volunteers, set as the competition manager would.
  await t.owner(`update public.competitions set event_day = true where id = $1`, [comp]);
  for (const u of [SELLER, JUDGE])
    await t.owner(
      `insert into public.competition_judges (competition_id, user_id, roles)
       values ($1, $2, array['judge'])`,
      [comp, u]
    );
  ({ id: free } = await one(
    t.as<{ id: string }>(ROOT, `select public.save_ticket_type($1, null, $2::jsonb) as id`, [
      comp,
      JSON.stringify({ name: 'Spectator', kind: 'free', capacity: 3 })
    ])
  ));
});

const openPaid = async () => {
  await sw('event_payments');
  await t.as(ROOT, `select public.set_event_charges($1, true)`, [comp]);
  ({ id: paid } = await one(
    t.as<{ id: string }>(ROOT, `select public.save_ticket_type($1, null, $2::jsonb) as id`, [
      comp,
      JSON.stringify({ name: 'Walk-in', kind: 'paid', price_cents: 3000, capacity: 100 })
    ])
  ));
};

describe('door sales', () => {
  it('needs the door sales role and its training; the door is never locked by passes', async () => {
    const setup = `select public.door_sales_setup($1) as v`;
    await expect(t.as(SELLER, setup, [comp])).rejects.toThrow(/sell at this event's door/);
    await t.owner(
      `update public.competition_judges set roles = array['door_sales'] where user_id = $1`,
      [SELLER]
    );
    await expect(t.as(SELLER, setup, [comp])).rejects.toThrow(/sell at this event's door/);
    const wrong = await one(
      t.as<{ ok: boolean }>(
        SELLER,
        `select public.pass_volunteer_training('door_sales', array[0, 0, 0, 0]) as ok`
      )
    );
    expect(wrong.ok).toBe(false);
    await t.as(SELLER, `select public.pass_volunteer_training('door_sales', array[2, 0, 1, 0])`);
    await t.owner(`update public.competitions set passes_unlock = true where id = $1`, [comp]);
    const v = await one(
      t.as<{ v: { name: string; types: { id: string }[]; charge_block: string } }>(SELLER, setup, [
        comp
      ])
    );
    expect(v.v.name).toBe('Rhino Run');
    expect(v.v.types.map((x) => x.id)).toEqual([free]);
    expect(v.v.charge_block).toMatch(/not open yet/);
    // A judge without the role can't sell.
    await expect(t.as(JUDGE, setup, [comp])).rejects.toThrow(/sell at this event's door/);
    const roles = await t.as<{ role: string }>(
      SELLER,
      `select role from public.my_volunteer_roles($1) where allowed`,
      [comp]
    );
    expect(roles.map((r) => r.role)).toEqual(['door_sales']);
  });

  it('free walk-ins: passes at once, checked in, a sale sent twice kept once, sold out unless offline', async () => {
    const a = sale({ type: free, seats: 2, method: 'free' });
    const [first] = await sell(ROOT, [a]);
    expect(first).toMatchObject({ status: 'paid', total_cents: 0 });
    expect(first?.passes).toHaveLength(2);
    const [again] = await sell(ROOT, [a]);
    expect(again?.reference).toBe(first?.reference);
    const arrived = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.event_pass_scans where method = 'door'`
    );
    expect(arrived[0]?.n).toBe(2);
    // One seat left: two more are refused at the door now, but kept when sold offline earlier.
    const [late, offline] = await sell(ROOT, [
      sale({ type: free, seats: 2, method: 'free' }),
      sale({ type: free, seats: 2, method: 'free', offline: true })
    ]);
    expect(late?.error).toMatch(/sold out/);
    expect(offline).toMatchObject({ status: 'paid', over_capacity: true });
    const [cash] = await sell(ROOT, [sale({ type: free, method: 'cash' })]);
    expect(cash?.error).toMatch(/free/);
    const audit = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'tickets.door_sale'`
    );
    expect(audit[0]?.n).toBe(2);
  });

  it('paid door sales follow the legal switch; cash and card machine; pay by link', async () => {
    const [blocked] = await sell(ROOT, [sale({ type: free, method: 'free' })]);
    expect(blocked?.status).toBe('paid');
    await openPaid();
    const [cash, machine, noSlip] = await sell(ROOT, [
      sale({ type: paid, seats: 2, method: 'cash' }),
      sale({ type: paid, method: 'card_machine', note: 'SLIP 0042' }),
      sale({ type: paid, method: 'card_machine' })
    ]);
    expect(cash).toMatchObject({ status: 'paid', total_cents: 6000 });
    expect(machine).toMatchObject({ status: 'paid', total_cents: 3000 });
    expect(noSlip?.error).toMatch(/slip/);
    const link = await one(
      t.as<{ v: { reference: string; token: string; total_cents: number } }>(
        ROOT,
        `select public.door_sale_link($1, $2::jsonb) as v`,
        [comp, JSON.stringify({ type: paid, seats: 1, desk: 'Gate 1' })]
      )
    );
    expect(link.v.total_cents).toBe(3000);
    // The buyer pays on their own phone through the shop service.
    await t.service(`select public.ticket_payment_start($1, $2, 'test', 'pay_door_1')`, [
      link.v.reference,
      link.v.token
    ]);
    await t.service(`select public.ticket_payment_result('test', 'pay_door_1', true, 3000)`);
    const state = await one(
      t.as<{ v: { status: string; passes: unknown[] } }>(
        ROOT,
        `select public.door_sale_state($1, $2) as v`,
        [comp, link.v.reference]
      )
    );
    expect(state.v.status).toBe('paid');
    expect(state.v.passes).toHaveLength(1);
    // The switch off again: paid door sales stop.
    await t.owner(`update public.legal_switches set is_on = false where key = 'event_payments'`);
    const [off] = await sell(ROOT, [sale({ type: paid, method: 'cash' })]);
    expect(off?.error).toMatch(/not open yet/);
  });

  it('cash-up: the box should hold the float plus cash, in and out; a difference is explained', async () => {
    await openPaid();
    await sell(ROOT, [
      sale({ type: paid, seats: 2, method: 'cash' }),
      sale({ type: paid, method: 'card_machine', note: 'SLIP 1' }),
      sale({ type: free, method: 'free' })
    ]);
    const entry = (p: Record<string, unknown>) =>
      t.as(ROOT, `select public.record_cash_entry($1, $2::jsonb)`, [
        comp,
        JSON.stringify({ desk: 'Gate 1', client_id: randomUUID(), ...p })
      ]);
    const float = { client_id: randomUUID(), kind: 'float', amount_cents: 20000 };
    await entry(float);
    await entry(float); // sent twice: kept once
    await expect(entry({ kind: 'out', amount_cents: 5000 })).rejects.toThrow();
    await entry({ kind: 'out', amount_cents: 5000, note: 'to the safe' });
    const v = await cashup(ROOT);
    expect(v.figures).toMatchObject({
      tickets: 4,
      free_tickets: 1,
      cash_cents: 6000,
      cash_sales: 1,
      card_machine_cents: 3000,
      float_cents: 20000,
      out_cents: 5000,
      expected_cash_cents: 21000
    });
    expect(v.cashup).toBeNull();
    const close = (counted: number, why: string | null) =>
      t.as<{ d: number }>(
        ROOT,
        `select public.close_door_cashup($1, 'Gate 1', null, $2, $3) as d`,
        [comp, counted, why]
      );
    await expect(close(20000, null)).rejects.toThrow(/explain the difference/);
    expect((await one(close(20000, 'Gave R10 change twice')))?.d).toBe(-1000);
    expect((await one(close(21000, null)))?.d).toBe(0);
    expect((await cashup(ROOT)).cashup).toMatchObject({ counted_cents: 21000 });
    const all = await one(
      t.as<{ v: { desk: string; figures: { expected_cash_cents: number }; cashup: unknown }[] }>(
        ROOT,
        `select public.event_door_cashups($1) as v`,
        [comp]
      )
    );
    expect(all.v).toMatchObject([{ desk: 'Gate 1', figures: { expected_cash_cents: 21000 } }]);
    await expect(t.as(SELLER, `select public.event_door_cashups($1)`, [comp])).rejects.toThrow(
      /organise/
    );
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action in ('tickets.cash_entry', 'tickets.cashup', 'tickets.cashups') order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'tickets.cash_entry',
      'tickets.cash_entry',
      'tickets.cashup',
      'tickets.cashup',
      'tickets.cashups'
    ]);
  });
});
