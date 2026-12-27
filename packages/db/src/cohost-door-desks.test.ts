// One host per door desk on co-hosted events (migration 0475; event builder EV-PAY-c2, EV-73): a
// desk is made for one host and kept, sells only that host's tickets (cash, card machine and pay
// by link), refunds only that host's orders, and its money goes only to that host.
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
const payee = async (reference: string) =>
  await one(
    t.owner<{ payee_org: string | null; fee_cents: number }>(
      `select payee_org, fee_cents from public.ticket_orders where reference = $1`,
      [reference]
    )
  );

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

describe('co-hosts’ door desks', () => {
  it('a desk is made for one host, sells only its tickets and pays only that host', async () => {
    const [a, b] = await sell([
      sale({ type: coType, desk: 'Gate 2', host: coOrg }),
      sale({ type: leadType, desk: 'Gate 2', host: coOrg })
    ]);
    expect(a?.error).toBeUndefined();
    expect(b?.error).toMatch(/only its own host's tickets/);
    // The co-host's cash sale: the co-host's money, no lead fee.
    expect(await payee(a?.reference ?? '')).toEqual({ payee_org: coOrg, fee_cents: 0 });
    expect(a?.total_cents).toBe(3000);
    // The lead's desk (no host given) sells the lead's tickets with the lead's fee.
    const [c, d] = await sell([
      sale({ type: leadType, desk: 'Gate 1' }),
      sale({ type: coType, desk: 'Gate 1' })
    ]);
    expect(await payee(c?.reference ?? '')).toEqual({ payee_org: leadOrg, fee_cents: 500 });
    expect(d?.error).toMatch(/only its own host's tickets/);
    // A desk keeps its host: naming another one for it is refused.
    const [e] = await sell([sale({ type: leadType, desk: 'Gate 2' })]);
    expect(e?.error).toMatch(/sells for another host/);
    await expect(
      t.owner(`update public.event_door_desks set host_org = null where desk = 'Gate 2'`)
    ).rejects.toThrow(/keeps its host/);
    // The door phone lists the hosts, the desks and each type's host.
    const setup = await one(
      t.as<{
        v: {
          hosts: { id: string; lead: boolean }[];
          desks: { desk: string; host: string | null }[];
          types: {
            id: string;
            host: string | null;
            door_fee: number;
            charge_block: string | null;
          }[];
        };
      }>(LEAD, `select public.door_sales_setup($1) as v`, [comp])
    );
    expect(setup.v.hosts.map((h) => [h.id, h.lead])).toEqual([
      [leadOrg, true],
      [coOrg, false]
    ]);
    expect(setup.v.desks).toEqual([
      { desk: 'Gate 1', host: null },
      { desk: 'Gate 2', host: coOrg }
    ]);
    expect(setup.v.types.find((x) => x.id === coType)).toMatchObject({
      host: coOrg,
      door_fee: 0,
      charge_block: null
    });
    expect(setup.v.types.find((x) => x.id === leadType)).toMatchObject({ door_fee: 500 });
  });

  it('pay by link, cash entries and refunds follow the desk’s host', async () => {
    const link = await one(
      t.as<{ v: { reference: string; total_cents: number } }>(
        LEAD,
        `select public.door_sale_link($1, $2::jsonb) as v`,
        [comp, JSON.stringify({ type: coType, seats: 2, desk: 'Partner desk', host: coOrg })]
      )
    );
    expect(link.v.total_cents).toBe(6000);
    expect(await payee(link.v.reference)).toEqual({ payee_org: coOrg, fee_cents: 0 });
    await expect(
      t.as(LEAD, `select public.door_sale_link($1, $2::jsonb)`, [
        comp,
        JSON.stringify({ type: leadType, seats: 1, desk: 'Partner desk', host: coOrg })
      ])
    ).rejects.toThrow(/only its own host's tickets/);
    // The cash box: a new desk is made for the host the phone names; an existing one keeps its own.
    await t.as(LEAD, `select public.record_cash_entry($1, $2::jsonb)`, [
      comp,
      JSON.stringify({
        client_id: randomUUID(),
        desk: 'Partner desk',
        host: coOrg,
        kind: 'float',
        amount_cents: 20000
      })
    ]);
    await expect(
      t.as(LEAD, `select public.record_cash_entry($1, $2::jsonb)`, [
        comp,
        JSON.stringify({
          client_id: randomUUID(),
          desk: 'Partner desk',
          kind: 'float',
          amount_cents: 1
        })
      ])
    ).rejects.toThrow(/sells for another host/);
    // A lead's cash sale can't be refunded from the co-host's box.
    const [lead] = await sell([sale({ type: leadType, desk: 'Gate 1' })]);
    await expect(
      t.as(LEAD, `select public.door_refund($1, $2, 1, 'Partner desk', null)`, [
        comp,
        lead?.reference
      ])
    ).rejects.toThrow(/sells for another host/);
    await t.as(LEAD, `select public.door_refund($1, $2, 1, 'Gate 1', null)`, [
      comp,
      lead?.reference
    ]);
    // The organiser's cash-ups name each desk's host.
    const ups = await one(
      t.as<{ v: { desk: string; host: string }[] }>(
        LEAD,
        `select public.event_door_cashups($1) as v`,
        [comp]
      )
    );
    expect(ups.v.map((u) => [u.desk, u.host]).sort()).toEqual([
      ['Gate 1', 'Robot League SA'],
      ['Partner desk', 'Maker Trust']
    ]);
  });

  it('a co-host who leaves stops selling at its desk', async () => {
    await t.owner(
      `update public.event_cohosts set status = 'left' where competition_id = $1 and organisation_id = $2`,
      [comp, coOrg]
    );
    const [a] = await sell([sale({ type: coType, desk: 'Gate 3', host: coOrg })]);
    expect(a?.error).toMatch(/co-host of this event/);
  });
});
