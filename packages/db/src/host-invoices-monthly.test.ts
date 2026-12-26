// Sales-based fees invoiced monthly, the credit limit and deposits (migration 0491; event builder
// EV-PAY-d2, EV-79): our fee on tickets sold through a host's own checkout goes on one invoice a
// month, less refunds; a credit limit refuses an order by invoice that would pass it and stops new
// paid events while passed; a deposit keeps a large event closed until it is paid.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000061';
const OTHER = '00000000-0000-4000-8000-000000000062';
const MANAGER = '00000000-0000-4000-8000-000000000063';
let t: TestDb;
let leadOrg: string;
let otherOrg: string;
let comp: string;

interface Invoice {
  number: string;
  kind: string;
  period: string | null;
  event: string | null;
  lines: {
    event: string;
    seats: number;
    sales_cents: number;
    refunded_seats: number;
    fee_cents: number;
  }[];
  total_cents: number;
  status: string;
  overdue: boolean;
}
interface Mine {
  invoices: Invoice[];
  terms_days: number;
  credit_limit_cents: number | null;
  open_cents: number;
  blocked: boolean;
}

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const org = async (name: string, admin: string, kind = 'organiser') => {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ($1, $2, 'Gauteng', now(), 'official_email') returning id`,
      [kind, name]
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [id, admin]
  );
  return id;
};
const CODES = ['BCDFGHJK', 'CDFGHJKB', 'DFGHJKBC', 'FGHJKBCD', 'GHJKBCDF'];
let codes = 0;
const event = async (name: string, owner: string) =>
  (
    await one(
      t.owner<{ id: string }>(
        `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
           closes_at, invite_code, status, visibility)
         values ($1, $2, 'robot_timed', array['4-6'], now() - interval '1 day',
           now() + interval '9 days', $3, 'draft', 'public')
         returning id`,
        [owner, name, CODES[codes++ % CODES.length]]
      )
    )
  ).id;
const LAST_MONTH = `(date_trunc('month', public.sa_today()) - interval '1 month')::date`;
let refs = 0;
/** A paid order of seats × unit cents, paid into payee's account days into last month. */
const sale = async (c: string, payee: string, seats: number, unit: number, method = 'card') => {
  const type = await one(
    t.owner<{ id: string }>(
      `insert into public.ticket_types (competition_id, name, kind, price_cents, capacity)
       values ($1, 'Spectator', 'paid', $2, 500) returning id`,
      [c, unit]
    )
  );
  const ref = `T-2026-${'ABCDEFGH'[refs++]}BC234`;
  return (
    await one(
      t.owner<{ id: string }>(
        `insert into public.ticket_orders (reference, competition_id, ticket_type_id, buyer_name,
           buyer_email, seats, unit_cents, fee_cents, total_cents, pay_method, status, payee_org,
           paid_at, door_by, door_desk)
         values ($1, $2, $3, 'A Buyer', 'buyer@example.org', $4::int, $5::int, 0, $4::int * $5::int, $6, 'paid', $7,
           (${LAST_MONTH} + interval '2 days')::timestamp at time zone 'Africa/Johannesburg',
           case when $6 = 'cash' then $8::uuid end, case when $6 = 'cash' then 'Gate' end)
         returning id`,
        [ref, c, type.id, seats, unit, method, payee, ROOT]
      )
    )
  ).id;
};
const mine = async (o = leadOrg, who = LEAD) =>
  (await one(t.as<{ m: Mine }>(who, `select public.my_host_invoices($1) as m`, [o]))).m;
const issue = async (who = MANAGER, month: 'last' | 'this' = 'last') => {
  const { m } = await one(
    t.owner<{ m: string }>(
      month === 'last' ? `select ${LAST_MONTH}::text as m` : `select public.sa_today()::text as m`
    )
  );
  return (
    await one(
      t.as<{ n: number }>(who, `select public.issue_host_sales_invoices($1::date) as n`, [m])
    )
  ).n;
};
const audits = async (action: string) =>
  (
    await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = $1`,
      [action]
    )
  )[0]?.n;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [OTHER]: 'other@example.org',
    [MANAGER]: 'manager@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, OTHER, MANAGER]) await t.as(u, `select public.touch_adult()`);
  await t.as(ROOT, `select public.grant_role($1, 'competition_manager')`, [MANAGER]);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key in ('guest_teams', 'foundations')`
  );
  leadOrg = await org('Robot League SA', LEAD);
  otherOrg = await org('Maker Trust', OTHER, 'foundation');
  comp = await event('League Day', leadOrg);
  // Our fee for outside organisers: R2 a ticket plus 5% of its price.
  await t.owner(
    `insert into public.ticket_fees (organiser, fixed_cents, percent_bp) values
       ('organiser', 200, 500), ('foundation', 300, 0)`
  );
  await t.owner(
    `update public.module_kind_defaults set is_on = true
      where module = 'event_services_pricing' and kind = 'organiser'`
  );
  await t.as(ROOT, `select public.set_event_service('timed_run', true, 'per_event', 5000)`);
});

describe('sales-based fees invoiced monthly (EV-79)', () => {
  it('one invoice a month per host, from its checkout sales less refunds', async () => {
    const second = await event('Second Day', leadOrg);
    const order = await sale(comp, leadOrg, 4, 6000); // 4 × (200 + 300) = 2000
    await sale(second, leadOrg, 2, 10000); // 2 × (200 + 500) = 1400
    await sale(comp, leadOrg, 3, 6000, 'cash'); // at the door, not through the checkout
    await t.owner(
      `insert into public.ticket_refunds (order_id, competition_id, seats, amount_cents, reason,
         method, status, done_at)
       values ($1, $2, 1, 6000, 'organiser', 'provider', 'done',
         (${LAST_MONTH} + interval '5 days')::timestamp at time zone 'Africa/Johannesburg')`,
      [order, comp]
    );
    // A foundation's sales stay on its licence's invoice.
    await sale(comp, otherOrg, 5, 6000);

    await expect(issue(LEAD)).rejects.toThrow(/owner or a competition manager/);
    await expect(issue(MANAGER, 'this')).rejects.toThrow(/not ended/);
    expect(await issue()).toBe(1);
    // Never twice for the same month, by the back office or the shop service's daily run.
    expect(await issue()).toBe(0);
    expect(
      (await one(t.service<{ n: number }>(`select public.shop_issue_host_sales_invoices() as n`))).n
    ).toBe(0);

    const m = await mine();
    expect(m.invoices).toHaveLength(1);
    const inv = m.invoices[0];
    expect(inv).toMatchObject({ kind: 'sales', total_cents: 2900, status: 'open' });
    expect(inv?.period).toMatch(/^\d{4}-\d{2}-01$/);
    expect(inv?.lines).toEqual([
      expect.objectContaining({
        event: 'League Day',
        seats: 4,
        refunded_seats: 1,
        fee_cents: 1500
      }),
      expect.objectContaining({
        event: 'Second Day',
        seats: 2,
        sales_cents: 20000,
        fee_cents: 1400
      })
    ]);
    expect((await mine(otherOrg, OTHER)).invoices).toEqual([]);
    await expect(mine(leadOrg, OTHER)).rejects.toThrow(/admin/);

    // Paid by EFT on its own (no services order).
    await t.as(MANAGER, `select public.mark_host_invoice_paid($1)`, [inv?.number]);
    expect((await mine()).invoices[0]?.status).toBe('paid');
    expect(await audits('events.invoice_issued')).toBe(1);
    expect(await audits('events.invoice_paid')).toBe(1);
  });

  it('no fee, no invoice', async () => {
    await t.owner(`delete from public.ticket_fees`);
    await sale(comp, leadOrg, 4, 6000);
    expect(await issue()).toBe(0);
  });
});

describe('the credit limit (EV-79)', () => {
  it('refuses an order by invoice over the limit and stops new paid events while over it', async () => {
    await expect(
      t.as(MANAGER, `select public.set_host_credit_limit($1, 4000)`, [leadOrg])
    ).rejects.toThrow(/owner/);
    await t.as(ROOT, `select public.set_host_credit_limit($1, 4000)`, [leadOrg]);
    expect((await mine()).credit_limit_cents).toBe(4000);
    const place = (method: string) =>
      t.as(LEAD, `select public.place_event_services_order($1, $2::jsonb, $3)`, [
        comp,
        JSON.stringify({ items: ['timed_run'] }),
        method
      ]);
    await expect(place('invoice')).rejects.toThrow(/credit limit/);
    await place('card');

    // Raised: the order goes on the invoice. Then lowered below what is open: no new paid event.
    await t.as(ROOT, `select public.set_host_credit_limit($1, 5000)`, [leadOrg]);
    await place('invoice');
    expect((await mine()).open_cents).toBe(5000);
    await t.as(ROOT, `select public.set_host_credit_limit($1, 1000)`, [leadOrg]);
    expect((await mine()).blocked).toBe(true);
    const fresh = await event('New Day', leadOrg);
    const paidType = () =>
      t.owner(
        `insert into public.ticket_types (competition_id, name, kind, price_cents, capacity)
         values ($1, 'Spectator', 'paid', 6000, 100)`,
        [fresh]
      );
    await expect(paidType()).rejects.toThrow(/over your credit limit/);
    await t.as(ROOT, `select public.set_host_credit_limit($1, null)`, [leadOrg]);
    await paidType();
    expect(await audits('events.credit_limit')).toBe(4);
  });
});

describe('a deposit for a large event (EV-79)', () => {
  it('is invoiced to the lead host and keeps the event closed until paid', async () => {
    // The event's services are paid, so only the deposit holds it back.
    await t.as(LEAD, `select public.place_event_services_order($1, $2::jsonb, 'card')`, [
      comp,
      JSON.stringify({ items: ['timed_run'] })
    ]);
    await t.owner(
      `update public.event_service_orders set status = 'paid', paid_at = now()
        where competition_id = $1`,
      [comp]
    );
    await expect(
      t.as(MANAGER, `select public.set_event_deposit($1, 50000)`, [comp])
    ).rejects.toThrow(/owner/);
    await t.as(ROOT, `select public.set_event_deposit($1, 50000)`, [comp]);
    // Changed before it is paid: the old one is void, the new one open.
    await t.as(ROOT, `select public.set_event_deposit($1, 80000)`, [comp]);
    const deposits = (await mine()).invoices.filter((i) => i.kind === 'deposit');
    expect(deposits).toEqual([
      expect.objectContaining({ total_cents: 80000, status: 'open', event: 'League Day' })
    ]);
    await expect(
      t.owner(`update public.competitions set status = 'open' where id = $1`, [comp])
    ).rejects.toThrow(/deposit/);
    await t.as(ROOT, `select public.mark_host_invoice_paid($1)`, [deposits[0]?.number]);
    await t.owner(`update public.competitions set status = 'open' where id = $1`, [comp]);
    await expect(t.as(ROOT, `select public.set_event_deposit($1, 0)`, [comp])).rejects.toThrow(
      /already paid/
    );

    // Only an outside organiser's event.
    const club = await org('Hill Robot Club', OTHER, 'club');
    const theirs = await event('Club Day', club);
    await expect(
      t.as(ROOT, `select public.set_event_deposit($1, 50000)`, [theirs])
    ).rejects.toThrow(/outside organiser/);
    expect(await audits('events.deposit')).toBe(2);
  });
});
