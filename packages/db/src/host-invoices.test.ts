// Our service fees on the host's invoice (migration 0489; event builder EV-PAY-d1, EV-79): every
// services order by invoice gets an invoice due after the host's payment terms; the invoice
// follows its order (paid, void); reminders are counted; an overdue invoice stops the host from
// starting a new paid event while its existing events keep running.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000051';
const CO = '00000000-0000-4000-8000-000000000052';
const MANAGER = '00000000-0000-4000-8000-000000000053';
let t: TestDb;
let comp: string;
let leadOrg: string;
let coOrg: string;

interface Invoice {
  number: string;
  issued_on: string;
  due_on: string;
  status: string;
  overdue: boolean;
}
interface Order {
  reference: string;
  method: string;
  status: string;
  total_cents: number;
  invoice: Invoice | null;
}
interface BackOffice {
  invoices: (Invoice & {
    organisation: string;
    event: string;
    order: string;
    total_cents: number;
    paid_via: string | null;
    reminders: number;
  })[];
  terms: { organisation_id: string; days: number }[];
  default_days: number;
}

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
const place = async (method: string, c = comp) =>
  (
    await one(
      t.as<{ o: Order }>(LEAD, `select public.place_event_services_order($1, $2::jsonb, $3) as o`, [
        c,
        JSON.stringify({ items: ['timed_run'] }),
        method
      ])
    )
  ).o;
const menu = async (c = comp) =>
  (
    await one(
      t.as<{ m: { order: Order | null } }>(LEAD, `select public.event_services_menu($1) as m`, [c])
    )
  ).m;
const board = async (who = ROOT) =>
  (await one(t.as<{ b: BackOffice }>(who, `select public.host_invoices_back_office() as b`))).b;
const today = async () =>
  (await one(t.owner<{ d: string }>(`select public.sa_today()::text as d`))).d;
const plusDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const paidType = (c: string, host: string | null = null) =>
  t.owner(
    `insert into public.ticket_types (competition_id, name, kind, price_cents, capacity, host_org)
     values ($1, 'Spectator', 'paid', 6000, 100, $2)`,
    [c, host]
  );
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
    [CO]: 'co@example.org',
    [MANAGER]: 'manager@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, CO, MANAGER]) await t.as(u, `select public.touch_adult()`);
  await t.as(ROOT, `select public.grant_role($1, 'competition_manager')`, [MANAGER]);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key = 'guest_teams'`
  );
  leadOrg = await org('Robot League SA', LEAD);
  coOrg = await org('Maker Trust', CO);
  comp = await event('League Day', leadOrg);
  await t.owner(
    `update public.module_kind_defaults set is_on = true
      where module = 'event_services_pricing' and kind = 'organiser'`
  );
  await t.as(ROOT, `select public.set_event_service('timed_run', true, 'per_event', 5000)`);
});

describe('invoices for event services (EV-79)', () => {
  it('an order by invoice gets an invoice due after the host’s terms, paid with its order', async () => {
    const d = await today();
    const o = await place('invoice');
    expect(o.invoice).toMatchObject({
      issued_on: d,
      due_on: plusDays(d, 14),
      status: 'open',
      overdue: false
    });
    expect(o.invoice?.number).toMatch(/^INV-\d{4}-[A-HJ-NP-Z2-9]{6}$/);
    expect((await menu()).order?.invoice?.number).toBe(o.invoice?.number);

    // Other terms for this host: its next invoice is due 30 days after it is issued.
    await expect(
      t.as(MANAGER, `select public.set_host_payment_terms($1, 30)`, [leadOrg])
    ).rejects.toThrow(/owner/);
    await expect(
      t.as(ROOT, `select public.set_host_payment_terms($1, 91)`, [leadOrg])
    ).rejects.toThrow(/0 to 90/);
    await t.as(ROOT, `select public.set_host_payment_terms($1, 30)`, [leadOrg]);
    const again = await place('invoice');
    expect(again.invoice?.due_on).toBe(plusDays(d, 30));
    expect((await board()).terms).toEqual([
      expect.objectContaining({ organisation_id: leadOrg, days: 30 })
    ]);
    // The first order was replaced, so its invoice is void.
    const b = await board(MANAGER);
    expect(b.invoices.find((i) => i.number === o.invoice?.number)?.status).toBe('void');

    // The money is in: the invoice and its order are paid; the event may open.
    await expect(
      t.as(LEAD, `select public.mark_host_invoice_paid($1)`, [again.invoice?.number])
    ).rejects.toThrow(/owner or a competition manager/);
    await t.as(MANAGER, `select public.mark_host_invoice_paid($1)`, [again.invoice?.number]);
    const paid = (await menu()).order;
    expect(paid).toMatchObject({ status: 'paid', invoice: { status: 'paid' } });
    expect((await board()).invoices.find((i) => i.number === again.invoice?.number)).toMatchObject({
      paid_via: 'eft',
      status: 'paid'
    });
    await t.owner(`update public.competitions set status = 'open' where id = $1`, [comp]);
    await expect(
      t.as(MANAGER, `select public.mark_host_invoice_paid($1)`, [again.invoice?.number])
    ).rejects.toThrow(/no open invoice/);

    expect(await audits('events.invoice_issued')).toBe(2);
    expect(await audits('events.invoice_void')).toBe(1);
    expect(await audits('events.invoice_paid')).toBe(1);
    expect(await audits('events.payment_terms')).toBe(1);
  });

  it('marking the order paid the old way pays the invoice; card orders have no invoice', async () => {
    const o = await place('invoice');
    await t.as(MANAGER, `select public.mark_event_services_paid($1)`, [o.reference]);
    expect((await menu()).order?.invoice?.status).toBe('paid');

    const other = await event('Second Day', leadOrg);
    const card = await place('card', other);
    expect(card.invoice).toBeNull();
  });

  it('a co-host’s order by invoice is invoiced to the co-host', async () => {
    await t.owner(
      `insert into public.event_cohosts (competition_id, organisation_id, status, joined_at)
       values ($1, $2, 'joined', now())`,
      [comp, coOrg]
    );
    await t.as(ROOT, `select public.set_event_service('big_screen', true, 'per_event', 4000)`);
    await t.as(ROOT, `select public.set_host_payment_terms($1, 7)`, [coOrg]);
    const d = await today();
    const [row] = await t.as<{ o: Order }>(
      CO,
      `select public.place_cohost_services_order($1, $2, $3::jsonb, 'invoice') as o`,
      [comp, coOrg, JSON.stringify({ items: ['big_screen'] })]
    );
    expect(row?.o.invoice?.due_on).toBe(plusDays(d, 7));
    const inv = (await board()).invoices.find((i) => i.number === row?.o.invoice?.number);
    expect(inv).toMatchObject({ organisation: 'Maker Trust', total_cents: 4000 });
  });

  it('reminders are counted on an open invoice and audited', async () => {
    const o = await place('invoice');
    const n = o.invoice?.number;
    await expect(t.as(LEAD, `select public.record_host_invoice_reminder($1)`, [n])).rejects.toThrow(
      /owner or a competition manager/
    );
    await t.as(MANAGER, `select public.record_host_invoice_reminder($1)`, [n]);
    const [r] = await t.as<{ n: number }>(
      ROOT,
      `select public.record_host_invoice_reminder($1) as n`,
      [n?.toLowerCase()]
    );
    expect(r?.n).toBe(2);
    expect((await board()).invoices[0]?.reminders).toBe(2);
    expect(await audits('events.invoice_reminder')).toBe(2);
    await t.as(ROOT, `select public.mark_host_invoice_paid($1)`, [n]);
    await expect(t.as(ROOT, `select public.record_host_invoice_reminder($1)`, [n])).rejects.toThrow(
      /no open invoice/
    );
  });
});

describe('the overdue rule (EV-79)', () => {
  it('no new paid event while an invoice is overdue; existing events keep running', async () => {
    const running = await event('Running Day', leadOrg);
    await paidType(running);
    const fresh = await event('New Day', leadOrg);

    const o = await place('invoice');
    // Not yet due: the host may start a new paid event.
    await paidType(fresh);
    await t.owner(`delete from public.ticket_types where competition_id = $1`, [fresh]);

    await t.owner(
      `update public.host_invoices set issued_on = issued_on - 20, due_on = due_on - 15
        where number = $1`,
      [o.invoice?.number]
    );
    expect((await menu()).order?.invoice?.overdue).toBe(true);
    expect((await board()).invoices[0]?.overdue).toBe(true);

    await expect(paidType(fresh)).rejects.toThrow(/invoice is overdue/);
    // Free tickets still work, and so does an event already selling paid tickets.
    await t.owner(
      `insert into public.ticket_types (competition_id, name, kind, capacity)
       values ($1, 'Free entry', 'free', 50)`,
      [fresh]
    );
    await paidType(running);
    // Another host's new event is not held back.
    const theirs = await event('Their Day', coOrg);
    await paidType(theirs);

    await t.as(ROOT, `select public.mark_host_invoice_paid($1)`, [o.invoice?.number]);
    await paidType(fresh);
  });
});

describe('paying an invoice through our payment link (EV-PAY-d3)', () => {
  const view = async (ref: string, who = LEAD) =>
    (
      await one(
        t.service<{ v: { card_ok: boolean; invoice: string | null } | null }>(
          `select public.event_services_pay_view($1, $2) as v`,
          [ref, who]
        )
      )
    ).v;
  const start = (ref: string, who = LEAD, pref = 'chk_0001') =>
    t.service<{ n: number }>(
      `select public.event_services_payment_start($1, $2, 'test', $3) as n`,
      [ref, who, pref]
    );
  const result = async (pref: string, cents: number) =>
    (
      await one(
        t.service<{ s: string }>(
          `select public.event_services_payment_result('test', $1, true, $2) as s`,
          [pref, cents]
        )
      )
    ).s;

  it('an open invoice is paid by card, its order with it, and marked paid by card', async () => {
    const o = await place('invoice');
    expect(await view(o.reference)).toMatchObject({ card_ok: true, invoice: o.invoice?.number });
    // Only the adult who ordered or an admin of the host organisation.
    expect(await view(o.reference, CO)).toBeNull();
    await expect(start(o.reference, CO)).rejects.toThrow(/no such order/);

    const [s] = await start(o.reference);
    expect(s?.n).toBe(o.total_cents);
    await expect(result('chk_0001', o.total_cents - 1)).rejects.toThrow(/does not match/);
    expect(await result('chk_0001', o.total_cents)).toBe('paid');

    expect((await menu()).order).toMatchObject({ status: 'paid', invoice: { status: 'paid' } });
    expect((await board()).invoices[0]).toMatchObject({ paid_via: 'card', status: 'paid' });
    expect(await audits('events.invoice_card_started')).toBe(1);
    expect(await audits('events.invoice_paid')).toBe(1);
    // Paid: no second card payment.
    expect(await view(o.reference)).toMatchObject({ card_ok: false });
    await expect(start(o.reference, LEAD, 'chk_0002')).rejects.toThrow(/not waiting/);
  });

  it('a void invoice can’t be paid by card; EFT still marks paid by EFT', async () => {
    const first = await place('invoice');
    const second = await place('invoice');
    expect(await view(first.reference)).toMatchObject({ card_ok: false });
    await expect(start(first.reference)).rejects.toThrow(/not waiting/);

    // A card checkout started but never finished, then the money came in by EFT.
    await start(second.reference, LEAD, 'chk_0003');
    await t.as(MANAGER, `select public.mark_host_invoice_paid($1)`, [second.invoice?.number]);
    expect(
      (await board()).invoices.find((i) => i.number === second.invoice?.number)?.paid_via
    ).toBe('eft');
    // The card result arriving afterwards changes nothing.
    expect(await result('chk_0003', second.total_cents)).toBe('paid');
  });
});
