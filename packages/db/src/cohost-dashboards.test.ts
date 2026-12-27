// Per-host dashboards and payout statements on co-hosted events (migration 0479; event builder
// EV-PAY-c3, EV-73): each host sees only its own sales; the lead host sees each co-host's totals,
// never their buyers; each host refunds and marks paid back only its own orders.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const CO = '00000000-0000-4000-8000-000000000032';
let t: TestDb;
let comp: string;
let leadOrg: string;
let coOrg: string;
let leadType: string;
let coType: string;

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
const saveType = async (p: Record<string, unknown>) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_ticket_type($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify(p)
      ])
    )
  ).id;
interface Sale {
  client_id: string;
  reference?: string;
  total_cents?: number;
  error?: string;
}
const sell = async (sales: Record<string, unknown>[]) =>
  (
    await one(
      t.as<{ v: Sale[] }>(LEAD, `select public.record_door_sales($1, $2::jsonb) as v`, [
        comp,
        JSON.stringify(sales)
      ])
    )
  ).v;
const sale = (p: Record<string, unknown>) => ({
  client_id: randomUUID(),
  seats: 1,
  method: 'cash',
  ...p
});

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
         closes_at, invite_code, status, visibility, event_day)
       values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public', true) returning id`,
      [leadOrg]
    )
  ));
  await t.owner(
    `insert into public.event_cohosts (competition_id, organisation_id, status, joined_at)
     values ($1, $2, 'joined', now())`,
    [comp, coOrg]
  );
  for (const [o, ref] of [
    [leadOrg, 'acct_lead'],
    [coOrg, 'acct_cohost']
  ] as const) {
    await t.as(ROOT, `select public.set_organiser_pay_account($1, 'test', $2, false)`, [o, ref]);
    // EV-PAY-e2: a host sells paid tickets once its seller details are in.
    await t.owner(
      `insert into public.host_seller_details (organisation_id, trading_name, email) values ($1, 'Seller', 'sales@example.org') on conflict do nothing`,
      [o]
    );
  }
  const paid = { kind: 'paid', price_cents: 3000, capacity: 50 };
  leadType = await saveType({ name: 'Lead walk-in', ...paid });
  coType = await saveType({ name: 'Partner walk-in', host: coOrg, ...paid });
  await t.as(LEAD, `select public.set_host_booking_fee($1, 500)`, [comp]);
});

interface Board {
  host: string;
  types: { name: string; sold: number }[];
  money: { cash: number; refunded: number; refunds_pending: number };
  refunds: { id: string; reference: string; status: string }[];
  cohosts?: {
    organisation: string;
    name: string;
    joined: boolean;
    seats: number;
    money_in: number;
    refunded: number;
    refunds_pending: number;
  }[];
}
interface Line {
  reference: string;
  ticket: string;
  line: string;
  net_cents: number;
}
const leadBoard = async () =>
  (await one(t.as<{ v: Board }>(LEAD, `select public.event_ticket_dashboard($1) as v`, [comp]))).v;
const coBoard = async (who = CO) =>
  (
    await one(
      t.as<{ v: Board }>(who, `select public.cohost_ticket_dashboard($1, $2) as v`, [comp, coOrg])
    )
  ).v;
const lines = async (who: string, host: string | null) =>
  (
    await one(
      t.as<{ v: Line[] }>(
        who,
        host
          ? `select public.cohost_payout_lines($1, $2) as v`
          : `select public.event_payout_lines($1) as v`,
        host ? [comp, host] : [comp]
      )
    )
  ).v;

describe('co-hosts’ dashboards and payout statements', () => {
  it('each host sees only its own sales; the lead sees co-hosts’ totals only', async () => {
    const [lead, co1, co2] = await sell([
      sale({ type: leadType, desk: 'Gate 1' }),
      sale({ type: coType, desk: 'Gate 2', host: coOrg, seats: 2 }),
      sale({ type: coType, desk: 'Gate 2', host: coOrg })
    ]);
    // The lead's dashboard: its own type and money; the co-host as totals.
    const lb = await leadBoard();
    expect(lb.host).toBe('Robot League SA');
    expect(lb.types.map((x) => [x.name, x.sold])).toEqual([['Lead walk-in', 1]]);
    expect(lb.money.cash).toBe(3500);
    expect(lb.cohosts).toEqual([
      {
        organisation: coOrg,
        name: 'Maker Trust',
        joined: true,
        seats: 3,
        money_in: 9000,
        refunded: 0,
        refunds_pending: 0
      }
    ]);
    expect(JSON.stringify(lb)).not.toContain(co1?.reference ?? 'x');
    // The lead's statement has only its own lines.
    const ll = await lines(LEAD, null);
    expect(ll.map((l) => l.reference)).toEqual([lead?.reference]);
    // The co-host's own dashboard and statement.
    const cb = await coBoard();
    expect(cb.host).toBe('Maker Trust');
    expect(cb.types.map((x) => [x.name, x.sold])).toEqual([['Partner walk-in', 3]]);
    expect(cb.money.cash).toBe(9000);
    expect(cb.cohosts).toBeUndefined();
    const cl = await lines(CO, coOrg);
    expect(cl.map((l) => l.reference).sort()).toEqual([co1?.reference, co2?.reference].sort());
    expect(cl.every((l) => l.ticket === 'Partner walk-in')).toBe(true);
    // The lead host can't ask for a co-host's books, nor a co-host for the lead's.
    await expect(coBoard(LEAD)).rejects.toThrow(/only its own sales/);
    await expect(lines(LEAD, coOrg)).rejects.toThrow(/only its own sales/);
    await expect(
      t.as(CO, `select public.cohost_ticket_dashboard($1, $2)`, [comp, leadOrg])
    ).rejects.toThrow(/only its own sales/);
    await expect(t.as(CO, `select public.event_ticket_dashboard($1)`, [comp])).rejects.toThrow(
      /only the organiser/
    );
    // Each look is audited, naming the co-host's books.
    const audit = await t.owner<{ action: string; after: { host?: string } | null }>(
      `select action, after from public.audit_log where action in ('tickets.dashboard', 'tickets.payout')
        order by at`
    );
    expect(audit.filter((a) => a.after?.host === coOrg).map((a) => a.action)).toEqual([
      'tickets.dashboard',
      'tickets.payout'
    ]);
  });

  it('each host refunds and marks paid back only its own orders', async () => {
    const [lead, co] = await sell([
      sale({ type: leadType, desk: 'Gate 1' }),
      sale({ type: coType, desk: 'Gate 2', host: coOrg })
    ]);
    await expect(
      t.as(LEAD, `select public.organiser_refund($1, 1, null)`, [co?.reference])
    ).rejects.toThrow(/order not found/);
    await expect(
      t.as(CO, `select public.organiser_refund($1, 1, null)`, [lead?.reference])
    ).rejects.toThrow(/order not found/);
    await t.as(CO, `select public.organiser_refund($1, 1, null)`, [co?.reference]);
    const pending = (await coBoard()).refunds.find((r) => r.reference === co?.reference);
    expect(pending?.status).toBe('pending');
    expect((await leadBoard()).refunds).toEqual([]);
    expect((await leadBoard()).cohosts?.[0]?.refunds_pending).toBe(3000);
    await expect(
      t.as(LEAD, `select public.mark_ticket_refund_done($1, null)`, [pending?.id])
    ).rejects.toThrow(/refund not found/);
    await t.as(CO, `select public.mark_ticket_refund_done($1, null)`, [pending?.id]);
    expect((await coBoard()).money.refunded).toBe(3000);
    expect((await leadBoard()).cohosts?.[0]).toMatchObject({ refunded: 3000, refunds_pending: 0 });
    // The lead still refunds its own.
    await t.as(LEAD, `select public.organiser_refund($1, 1, null)`, [lead?.reference]);
    expect((await leadBoard()).refunds.map((r) => r.reference)).toEqual([lead?.reference]);
  });

  it('a co-host who left keeps its own books', async () => {
    await sell([sale({ type: coType, desk: 'Gate 2', host: coOrg })]);
    await t.owner(
      `update public.event_cohosts set status = 'left' where competition_id = $1 and organisation_id = $2`,
      [comp, coOrg]
    );
    expect((await coBoard()).money.cash).toBe(3000);
    expect((await leadBoard()).cohosts?.[0]).toMatchObject({ joined: false, money_in: 3000 });
  });
});
