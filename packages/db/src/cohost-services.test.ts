// Event services paid by the host who switches them on (migration 0482; event builder EV-PAY-c4,
// EV-74): a co-host orders what it adds on its own bill, at its own price; each item has one
// host; the event opens once every joined host's order is paid; a co-host that leaves has its
// waiting order cancelled.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000041';
const CO = '00000000-0000-4000-8000-000000000042';
let t: TestDb;
let comp: string;
let leadOrg: string;
let coOrg: string;

interface Order {
  reference: string;
  method: string;
  status: string;
  total_cents: number;
  lines: { id: string; cents: number }[];
}
interface Menu {
  priced: boolean;
  items: { id: string; allowed: boolean; taken: boolean; price_cents: number | null }[];
  order: Order | null;
  host?: { organisation: string; name: string; joined: boolean };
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
const leadPlace = async (p: Record<string, unknown>, method: string) =>
  (
    await one(
      t.as<{ o: Order }>(LEAD, `select public.place_event_services_order($1, $2::jsonb, $3) as o`, [
        comp,
        JSON.stringify(p),
        method
      ])
    )
  ).o;
const coPlace = async (p: Record<string, unknown>, method: string, who = CO, host = coOrg) =>
  (
    await one(
      t.as<{ o: Order }>(
        who,
        `select public.place_cohost_services_order($1, $2, $3::jsonb, $4) as o`,
        [comp, host, JSON.stringify(p), method]
      )
    )
  ).o;
const coMenu = async () =>
  (
    await one(
      t.as<{ m: Menu }>(CO, `select public.cohost_services_menu($1, $2) as m`, [comp, coOrg])
    )
  ).m;
const leadMenu = async () =>
  (await one(t.as<{ m: Menu }>(LEAD, `select public.event_services_menu($1) as m`, [comp]))).m;
const open = () => t.owner(`update public.competitions set status = 'open' where id = $1`, [comp]);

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
      where key = 'guest_teams'`
  );
  leadOrg = await org('Robot League SA', LEAD);
  coOrg = await org('Maker Trust', CO);
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'draft', 'public') returning id`,
      [leadOrg]
    )
  ));
  await t.owner(
    `insert into public.event_cohosts (competition_id, organisation_id, status, joined_at)
     values ($1, $2, 'joined', now())`,
    [comp, coOrg]
  );
  await t.owner(
    `update public.module_kind_defaults set is_on = true
      where module = 'event_services_pricing' and kind = 'organiser'`
  );
  await t.as(ROOT, `select public.set_event_service('timed_run', true, 'per_event', 5000)`);
  await t.as(ROOT, `select public.set_event_service('big_screen', true, 'per_event', 9900)`);
  // The co-host has its own price for the big screen (EV-47 b3b): it pays that, not the list's.
  await t.as(
    ROOT,
    `select public.set_event_service_price('big_screen', null, $1, 'per_event', 4000)`,
    [coOrg]
  );
});

describe('services paid by the host who switches them on (EV-74)', () => {
  it('a co-host orders what it adds on its own bill, at its own price', async () => {
    const lead = await leadPlace({ items: ['timed_run'] }, 'invoice');
    expect(lead).toMatchObject({ status: 'awaiting_payment', total_cents: 5000 });

    const menu = await coMenu();
    expect(menu.host).toMatchObject({ organisation: coOrg, name: 'Maker Trust', joined: true });
    expect(menu.order).toBeNull();
    expect(menu.items.find((i) => i.id === 'timed_run')).toMatchObject({
      taken: true,
      allowed: false
    });
    expect(menu.items.find((i) => i.id === 'big_screen')).toMatchObject({
      taken: false,
      allowed: true,
      price_cents: 4000
    });

    const co = await coPlace({ items: ['big_screen'] }, 'invoice');
    expect(co).toMatchObject({ status: 'awaiting_payment', total_cents: 4000 });
    const [row] = await t.owner<{ organisation_id: string }>(
      `select organisation_id from public.event_service_orders where reference = $1`,
      [co.reference]
    );
    expect(row?.organisation_id).toBe(coOrg);

    // Each host sees only its own order; the lead sees the big screen as another host's.
    const lm = await leadMenu();
    expect(lm.order?.reference).toBe(lead.reference);
    expect(lm.items.find((i) => i.id === 'big_screen')).toMatchObject({ taken: true });
    expect((await coMenu()).order?.reference).toBe(co.reference);

    // The lead's new order replaces only its own waiting order.
    await leadPlace({ items: ['timed_run'] }, 'card');
    expect((await coMenu()).order?.status).toBe('awaiting_payment');
  });

  it('each item has one host, and only the co-host orders for itself', async () => {
    await coPlace({ items: ['big_screen'] }, 'invoice');
    await expect(leadPlace({ items: ['timed_run', 'big_screen'] }, 'invoice')).rejects.toThrow(
      /switched on by another host/
    );
    await leadPlace({ items: ['timed_run'] }, 'invoice');
    await expect(coPlace({ items: ['timed_run'] }, 'invoice')).rejects.toThrow(
      /switched on by another host/
    );
    // The lead host can't order for the co-host, nor the co-host for the lead.
    await expect(coPlace({ items: ['tickets'] }, 'invoice', LEAD)).rejects.toThrow(
      /co-host's organisers/
    );
    await expect(coPlace({ items: ['tickets'] }, 'invoice', CO, leadOrg)).rejects.toThrow(
      /co-host's organisers/
    );
    await expect(
      t.as(CO, `select public.place_event_services_order($1, '{"items":["tickets"]}', 'invoice')`, [
        comp
      ])
    ).rejects.toThrow(/only the organiser/);
    // A cancelled order frees its items.
    await t.as(CO, `select public.cancel_cohost_services_order($1, $2)`, [comp, coOrg]);
    await leadPlace({ items: ['timed_run', 'big_screen'] }, 'invoice');
  });

  it('opens once every joined host has paid; a co-host that leaves has its waiting order cancelled', async () => {
    const lead = await leadPlace({ items: ['timed_run'] }, 'invoice');
    const co = await coPlace({ items: ['big_screen'] }, 'invoice');
    await t.as(ROOT, `select public.mark_event_services_paid($1)`, [lead.reference]);
    await expect(open()).rejects.toThrow(/co-host's event services are still waiting/);
    await t.as(ROOT, `select public.mark_event_services_paid($1)`, [co.reference]);
    await open();

    // A second co-host that orders and then leaves: its waiting order is cancelled.
    await t.owner(`update public.competitions set status = 'draft' where id = $1`, [comp]);
    const waiting = await coPlace({ items: ['big_screen'] }, 'invoice').catch((e: Error) => e);
    expect(String(waiting)).toMatch(/paid already/);
    await t.as(ROOT, `select public.set_event_service('tickets', true, 'per_ticket', 100)`);
    const other = await org('Science Club', ROOT);
    await t.owner(
      `insert into public.event_cohosts (competition_id, organisation_id, status, joined_at)
       values ($1, $2, 'joined', now())`,
      [comp, other]
    );
    const third = await coPlace({ items: ['tickets'], tickets: 20 }, 'invoice', ROOT, other);
    expect(third).toMatchObject({ status: 'awaiting_payment', total_cents: 2000 });
    await t.as(ROOT, `select public.leave_cohost($1, $2)`, [comp, other]);
    const [row] = await t.owner<{ status: string }>(
      `select status from public.event_service_orders where reference = $1`,
      [third.reference]
    );
    expect(row?.status).toBe('cancelled');
    await open();
    // The co-host that left can't order again.
    await expect(coPlace({ items: ['tickets'] }, 'invoice', ROOT, other)).rejects.toThrow(
      /co-host's organisers/
    );
  });

  it('brings each host back to its own order from the card checkout', async () => {
    const co = await coPlace({ items: ['big_screen'] }, 'card');
    const place = async (who: string) =>
      (
        await one(
          t.as<{ p: unknown }>(who, `select public.event_services_order_place($1) as p`, [
            co.reference.toLowerCase()
          ])
        )
      ).p;
    expect(await place(CO)).toEqual({ competition: comp, host: coOrg });
    expect(await place(LEAD)).toBeNull();
  });
});
