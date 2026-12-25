// Event modules and priced event services (migration 0288; event builder EV-47, EV-48, EV-50):
// the five event modules checked as rows are written, the booking fee module, the price list with
// packages and discounts, the organiser's order, and an event that opens only once paid for.
import { beforeEach, describe, expect, it } from 'vitest';
import { SERVICE_ITEMS, quote } from '../../events/src/services';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

interface Quote {
  priced: boolean;
  lines: { id: string; cents: number; included: boolean }[];
  package_cents: number;
  subtotal_cents: number;
  discount_cents: number;
  total_cents: number;
  to_pay_cents: number;
}
interface ServiceOrder {
  reference: string;
  method: string;
  status: string;
  total_cents: number;
}
const quoteOf = async (p: Record<string, unknown>) =>
  (
    await one(
      t.as<{ q: Quote }>(LEAD, `select public.event_services_quote($1, $2::jsonb) as q`, [
        comp,
        JSON.stringify(p)
      ])
    )
  ).q;
const place = async (p: Record<string, unknown>, method: string) =>
  (
    await one(
      t.as<{ o: ServiceOrder }>(
        LEAD,
        `select public.place_event_services_order($1, $2::jsonb, $3) as o`,
        [comp, JSON.stringify(p), method]
      )
    )
  ).o;
const pricingOn = () =>
  t.owner(
    `update public.module_kind_defaults set is_on = true
      where module = 'event_services_pricing' and kind = 'organiser'`
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, STRANGER]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key = 'guest_teams'`
  );
  ({ id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('organiser', 'Robot League SA', 'Gauteng', now(), 'official_email') returning id`
    )
  ));
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'draft', 'public') returning id`,
      [org]
    )
  ));
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
});

describe('event modules (EV-50)', () => {
  it('lists the same items as packages/events and switches each module per organisation', async () => {
    const rows = await t.owner<{ id: string; kind: string; module: string | null }>(
      `select id, kind, module from public.event_services order by id`
    );
    expect(rows).toEqual(
      [...SERVICE_ITEMS]
        .map((s) => ({ id: s.id, kind: s.kind, module: s.module }))
        .sort((a, b) => (a.id < b.id ? -1 : 1))
    );
    const on = async (m: string) =>
      (
        await one(
          t.owner<{ on: boolean }>(`select public.event_module_on($1, $2) as on`, [comp, m])
        )
      ).on;
    expect(await on('event_tickets')).toBe(true);
    expect(await on('event_services_pricing')).toBe(false);

    // Tickets off for this organisation: no ticket type can be added, whatever the screen does.
    await t.owner(
      `insert into public.module_org_settings (organisation_id, module, is_on, reason)
       values ($1, 'event_tickets', false, 'Not offered to this organiser yet.')`,
      [org]
    );
    expect(await on('event_tickets')).toBe(false);
    expect(await on('event_door_sales')).toBe(false);
    await expect(
      t.as(LEAD, `select public.save_ticket_type($1, null, $2::jsonb)`, [
        comp,
        JSON.stringify({ name: 'Visitor', price_cents: 0, seats: 10 })
      ])
    ).rejects.toThrow(/event tickets is switched off/);
  });

  it('adds no booking fee while event_booking_fee is off', async () => {
    // Our booking fee is taken on our own events only (EV-46, migration 0470).
    await t.as(ROOT, `select public.set_ticket_fee('official', 300, 500)`);
    await t.owner(`update public.competitions set official = true where id = $1`, [comp]);
    const fee = async () =>
      (await one(t.owner<{ f: number }>(`select public.ticket_fee($1, 10000) as f`, [comp]))).f;
    expect(await fee()).toBe(800);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_booking_fee' and kind = 'organiser'`
    );
    expect(await fee()).toBe(0);
  });
});

describe('event services (EV-47, EV-48)', () => {
  it('is free while pricing is off: the order is paid at once', async () => {
    await t.as(ROOT, `select public.set_event_service('timed_run', true, 'per_event', 5000)`);
    const q = await quoteOf({ items: ['timed_run', 'tickets'], participants: 40 });
    expect(q).toMatchObject({ priced: false, total_cents: 0 });
    const o = await place({ items: ['timed_run'] }, 'invoice');
    expect(o).toMatchObject({ method: 'none', status: 'paid', total_cents: 0 });
    await t.owner(`update public.competitions set status = 'open' where id = $1`, [comp]);
  });

  it('prices items, packages and discounts as packages/events does, and gates opening', async () => {
    await pricingOn();
    // Only the owner sets prices.
    await expect(
      t.as(STRANGER, `select public.set_event_service('timed_run', true, 'per_event', 5000)`)
    ).rejects.toThrow(/owner|42501|permission/);
    await t.as(ROOT, `select public.set_event_service('timed_run', true, 'per_event', 5000)`);
    await t.as(
      ROOT,
      `select public.set_event_service('registration', true, 'per_participant', 200)`
    );
    await t.as(ROOT, `select public.set_event_service('tickets', true, 'per_ticket', 100)`);
    await t.as(ROOT, `select public.set_event_service('big_screen', false, null, null)`);
    await t.as(
      ROOT,
      `select public.save_event_service_package('starter', 'Starter', 6000,
         array['timed_run', 'registration'], true)`
    );
    await t.as(ROOT, `select public.set_event_service_discount('organiser', 1000)`);

    const ask = {
      items: ['timed_run', 'registration', 'tickets'],
      participants: 40,
      tickets: 30
    };
    const q = await quoteOf(ask);
    // 5000 + 40 × 200 + 30 × 100 = 16000; 10% off.
    expect(q).toMatchObject({ priced: true, subtotal_cents: 16000, discount_cents: 1600 });
    expect(q.total_cents).toBe(
      quote(
        ask.items,
        [
          { id: 'timed_run', basis: 'per_event', price_cents: 5000 },
          { id: 'registration', basis: 'per_participant', price_cents: 200 },
          { id: 'tickets', basis: 'per_ticket', price_cents: 100 }
        ],
        { participants: 40, tickets: 30 },
        null,
        1000
      ).total_cents
    );
    const withPkg = await quoteOf({ ...ask, package: 'starter' });
    // The package covers two items: 6000 + 3000 = 9000; 10% off.
    expect(withPkg).toMatchObject({ package_cents: 6000, subtotal_cents: 9000, total_cents: 8100 });
    expect(withPkg.lines.filter((l) => l.included).map((l) => l.id)).toEqual([
      'timed_run',
      'registration'
    ]);
    await expect(quoteOf({ items: ['big_screen'] })).rejects.toThrow(/not included/);

    // Only the organiser orders; the event can't open until the services are paid.
    await expect(t.as(STRANGER, `select public.event_services_menu($1)`, [comp])).rejects.toThrow(
      /organiser/
    );
    await expect(
      t.owner(`update public.competitions set status = 'open' where id = $1`, [comp])
    ).rejects.toThrow(/pay for the event's services/);
    const o = await place({ ...ask, package: 'starter' }, 'invoice');
    expect(o).toMatchObject({ method: 'invoice', status: 'awaiting_payment', total_cents: 8100 });
    expect(o.reference).toMatch(/^S-\d{4}-[A-Z2-9]{6}$/);
    await expect(
      t.owner(`update public.competitions set status = 'open' where id = $1`, [comp])
    ).rejects.toThrow(/pay for the event's services/);
    await t.as(ROOT, `select public.mark_event_services_paid($1)`, [o.reference]);
    await t.owner(`update public.competitions set status = 'open' where id = $1`, [comp]);
    await expect(place(ask, 'card')).rejects.toThrow(/paid already/);

    const menu = (
      await one(
        t.as<{ m: { order: ServiceOrder; discount_bp: number } }>(
          LEAD,
          `select public.event_services_menu($1) as m`,
          [comp]
        )
      )
    ).m;
    expect(menu.order).toMatchObject({ status: 'paid', total_cents: 8100 });
    expect(menu.discount_bp).toBe(1000);
    // The back office lists the organisers' events with whether their services are paid (0289).
    const bo = (
      await one(
        t.as<{ b: { events: { name: string; priced: boolean; paid: boolean }[] } }>(
          ROOT,
          `select public.event_services_back_office() as b`
        )
      )
    ).b;
    expect(bo.events).toMatchObject([{ name: 'League Day', priced: true, paid: true }]);
    await expect(t.as(LEAD, `select public.event_services_back_office()`)).rejects.toThrow(
      /owner or a competition manager/
    );
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.service%' order by id`
    );
    expect(audit.map((a) => a.action)).toContain('events.services_order');
    expect(audit.map((a) => a.action)).toContain('events.services_paid');
  });

  it('a sponsor pays, a waiting order can be replaced or cancelled, our own events are never priced', async () => {
    await pricingOn();
    await t.as(ROOT, `select public.set_event_service('timed_run', true, 'per_event', 5000)`);
    const first = await place({ items: ['timed_run'] }, 'card');
    expect(first).toMatchObject({ method: 'card', status: 'awaiting_payment' });
    const second = await place({ items: ['timed_run'] }, 'invoice');
    const live = await t.owner<{ reference: string; status: string }>(
      `select reference, status from public.event_service_orders order by created_at`
    );
    expect(live.map((l) => l.status)).toEqual(['cancelled', 'awaiting_payment']);
    expect(live[1]?.reference).toBe(second.reference);
    await t.as(LEAD, `select public.cancel_event_services_order($1)`, [comp]);

    await t.as(ROOT, `select public.set_event_services_sponsor($1, 'Rhino Fund')`, [comp]);
    const q = await quoteOf({ items: ['timed_run'] });
    expect(q).toMatchObject({ total_cents: 5000, to_pay_cents: 0 });
    const o = await place({ items: ['timed_run'] }, 'invoice');
    expect(o).toMatchObject({ method: 'none', status: 'paid', total_cents: 5000 });
    await t.owner(`update public.competitions set status = 'open' where id = $1`, [comp]);

    await t.owner(
      `update public.competitions set official = true, organisation_id = null where id = $1`,
      [comp]
    );
    expect(
      (await one(t.owner<{ p: boolean }>(`select public.event_services_priced($1) as p`, [comp]))).p
    ).toBe(false);
  });
});

describe('paying for event services by card (migration 0290)', () => {
  it('starts a checkout for the organiser only and pays when the amount matches', async () => {
    await pricingOn();
    await t.as(ROOT, `select public.set_event_service('timed_run', true, 'per_event', 5000)`);
    const o = await place({ items: ['timed_run'] }, 'card');
    const view = async (who: string) =>
      (
        await one(
          t.service<{ v: { total_cents: number; method: string } | null }>(
            `select public.event_services_pay_view($1, $2) as v`,
            [o.reference, who]
          )
        )
      ).v;
    expect(await view(LEAD)).toMatchObject({ total_cents: 5000, method: 'card' });
    expect(await view(STRANGER)).toBeNull();
    await expect(
      t.service(`select public.event_services_payment_start($1, $2, 'test', 'cs_abcdef')`, [
        o.reference,
        STRANGER
      ])
    ).rejects.toThrow(/no such order/);
    const started = await one(
      t.service<{ n: number }>(
        `select public.event_services_payment_start($1, $2, 'test', 'cs_abcdef') as n`,
        [o.reference, LEAD]
      )
    );
    expect(started.n).toBe(5000);
    const back = async (who: string) =>
      (
        await one(
          t.as<{ c: string | null }>(who, `select public.event_services_order_event($1) as c`, [
            o.reference.toLowerCase()
          ])
        )
      ).c;
    expect(await back(LEAD)).toBe(comp);
    expect(await back(STRANGER)).toBeNull();
    const result = async (ok: boolean, amount: number, ref = 'cs_abcdef') =>
      (
        await one(
          t.service<{ s: string | null }>(
            `select public.event_services_payment_result('test', $1, $2, $3) as s`,
            [ref, ok, amount]
          )
        )
      ).s;
    expect(await result(true, 5000, 'cs_other')).toBeNull();
    expect(await result(false, 0)).toBe('awaiting_payment');
    await expect(result(true, 100)).rejects.toThrow(/does not match/);
    expect(await result(true, 5000)).toBe('paid');
    expect(await result(true, 5000)).toBe('paid');
    await t.owner(`update public.competitions set status = 'open' where id = $1`, [comp]);
  });
});

describe('save as my template (EV-59, migration 0291)', () => {
  interface Saved {
    id: string;
    name: string;
    items: string[];
  }
  const mine = async (who = LEAD) =>
    (await one(t.as<{ m: Saved[] }>(who, `select public.my_event_templates($1) as m`, [comp]))).m;
  const save = (name: string, items: string[], who = LEAD) =>
    t.as(who, `select public.save_my_event_template($1, $2, $3)`, [comp, name, items]);

  it('keeps the cart in the organisation, replacing one of the same name', async () => {
    await save('League Day 2027', ['timed_run', 'inspection', 'timed_run', 'tickets']);
    expect(await mine()).toMatchObject([
      { name: 'League Day 2027', items: ['timed_run', 'inspection', 'tickets'] }
    ]);
    await save(' League Day 2027 ', ['rubric']);
    const list = await mine();
    expect(list).toHaveLength(1);
    expect(list[0]?.items).toEqual(['rubric']);
    // Another event of the same organisation sees it too.
    const { id: next } = await one(
      t.owner<{ id: string }>(
        `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
           closes_at, invite_code, status, visibility)
         values ($1, 'League Day 2027', 'robot_timed', array['4-6'], now() + interval '300 days',
           now() + interval '309 days', 'BCDFGHJM', 'draft', 'public') returning id`,
        [org]
      )
    );
    const other = await one(
      t.as<{ m: Saved[] }>(LEAD, `select public.my_event_templates($1) as m`, [next])
    );
    expect(other.m.map((x) => x.name)).toEqual(['League Day 2027']);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.template%'`
    );
    expect(audit.map((a) => a.action)).toEqual(['events.template_saved', 'events.template_saved']);
  });

  it('holds event services only, and only the organiser uses them', async () => {
    await expect(save('Bad', ['timed_run', 'names_of_children'])).rejects.toThrow(
      /event services only/
    );
    await expect(save('Mine now', ['rubric'], STRANGER)).rejects.toThrow(/only the organiser/);
    await save('Kept', ['rubric']);
    await expect(mine(STRANGER)).rejects.toThrow(/only the organiser/);
    const [k] = await mine();
    await expect(
      t.as(STRANGER, `select public.delete_my_event_template($1, $2)`, [comp, k?.id])
    ).rejects.toThrow(/only the organiser/);
    await t.as(LEAD, `select public.delete_my_event_template($1, $2)`, [comp, k?.id]);
    expect(await mine()).toEqual([]);
  });
});
