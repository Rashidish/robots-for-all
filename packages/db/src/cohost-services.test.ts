// Services paid by the host who switches them on (migration 0480; event builder EV-PAY-c4, EV-74):
// a joined co-host orders the services it adds in its own order, billed to its own organisation at
// its own prices; an item is ordered by one host only; the event opens on the lead host's order.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000041';
const CO = '00000000-0000-4000-8000-000000000042';
const STRANGER = '00000000-0000-4000-8000-000000000043';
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

interface Order {
  reference: string;
  method: string;
  status: string;
  total_cents: number;
  host: string | null;
  lines: { id: string; cents: number }[];
}
interface Menu {
  priced: boolean;
  host?: string | null;
  host_name?: string;
  items: { id: string; allowed: boolean; taken_by: string | null }[];
  order: Order | null;
}
const leadPlace = async (items: string[], method = 'invoice') =>
  (
    await one(
      t.as<{ o: Order }>(LEAD, `select public.place_event_services_order($1, $2::jsonb, $3) as o`, [
        comp,
        JSON.stringify({ items, participants: 20 }),
        method
      ])
    )
  ).o;
const coPlace = async (items: string[], method = 'invoice', who = CO) =>
  (
    await one(
      t.as<{ o: Order }>(
        who,
        `select public.place_cohost_services_order($1, $2, $3::jsonb, $4) as o`,
        [comp, coOrg, JSON.stringify({ items, participants: 20 }), method]
      )
    )
  ).o;
const coMenu = async (who = CO) =>
  (
    await one(
      t.as<{ m: Menu }>(who, `select public.cohost_services_menu($1, $2) as m`, [comp, coOrg])
    )
  ).m;
const leadMenu = async () =>
  (await one(t.as<{ m: Menu }>(LEAD, `select public.event_services_menu($1) as m`, [comp]))).m;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [CO]: 'co@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, CO, STRANGER]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key = 'guest_teams'`
  );
  leadOrg = await org('Robot League SA', LEAD);
  coOrg = await org('Maker Trust', CO);
  await org('Other Org', STRANGER);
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
  // Pricing on for organisers; three items priced per event.
  await t.owner(
    `update public.module_kind_defaults set is_on = true
      where module = 'event_services_pricing' and kind = 'organiser'`
  );
  await t.as(ROOT, `select public.set_event_service('timed_run', true, 'per_event', 5000)`);
  await t.as(ROOT, `select public.set_event_service('big_screen', true, 'per_event', 2000)`);
  await t.as(ROOT, `select public.set_event_service('follow', true, 'per_event', 1000)`);
});

describe('services paid by the host who switches them on (EV-74)', () => {
  it("bills a co-host's own order to its organisation; the event opens on the lead's", async () => {
    const lead = await leadPlace(['timed_run']);
    expect(lead).toMatchObject({ host: null, total_cents: 5000, status: 'awaiting_payment' });
    const co = await coPlace(['big_screen']);
    expect(co).toMatchObject({ host: coOrg, total_cents: 2000, status: 'awaiting_payment' });

    const rows = await t.owner<{ reference: string; organisation_id: string; host_org: string }>(
      `select reference, organisation_id, host_org from public.event_service_orders
        where competition_id = $1 and status <> 'cancelled' order by reference`,
      [comp]
    );
    expect(rows.find((r) => r.reference === co.reference)?.organisation_id).toBe(coOrg);
    expect(rows.find((r) => r.reference === lead.reference)?.organisation_id).toBe(leadOrg);

    // Each host sees only its own order.
    expect((await leadMenu()).order?.reference).toBe(lead.reference);
    expect((await coMenu()).order?.reference).toBe(co.reference);

    // The event waits for the lead host's order only; the co-host's stays on its own invoice.
    await expect(
      t.owner(`update public.competitions set status = 'open' where id = $1`, [comp])
    ).rejects.toThrow(/before it opens/);
    await t.as(ROOT, `select public.mark_event_services_paid($1)`, [lead.reference]);
    await t.owner(`update public.competitions set status = 'open' where id = $1`, [comp]);
    expect((await coMenu()).order?.status).toBe('awaiting_payment');

    // The co-host's admin may pay its order by card; the lead host's may not.
    const mayPay = async (who: string) =>
      (
        await one(
          t.owner<{ ok: boolean }>(
            `select public.may_pay_services(o, $2) as ok from public.event_service_orders o
              where o.reference = $1`,
            [co.reference, who]
          )
        )
      ).ok;
    expect(await mayPay(CO)).toBe(true);
    expect(await mayPay(LEAD)).toBe(false);
  });

  it('lets each item be ordered by one host only', async () => {
    await leadPlace(['timed_run', 'follow']);
    const m = await coMenu();
    expect(m.items.find((i) => i.id === 'timed_run')).toMatchObject({
      allowed: false,
      taken_by: 'Robot League SA'
    });
    expect(m.items.find((i) => i.id === 'big_screen')).toMatchObject({
      allowed: true,
      taken_by: null
    });
    await expect(coPlace(['timed_run'])).rejects.toThrow(/ordered by another host/);
    await coPlace(['big_screen']);

    // Now the lead can't take the co-host's item, but may replace its own order.
    expect((await leadMenu()).items.find((i) => i.id === 'big_screen')).toMatchObject({
      allowed: false,
      taken_by: 'Maker Trust'
    });
    await expect(leadPlace(['timed_run', 'big_screen'])).rejects.toThrow(/another host/);
    const again = await leadPlace(['timed_run']);
    expect(again.lines.map((l) => l.id)).toEqual(['timed_run']);
    // Follow was freed by the lead's new order, so the co-host may add it.
    expect((await coMenu()).items.find((i) => i.id === 'follow')?.allowed).toBe(true);
  });

  it("prices a co-host's order for the co-host", async () => {
    // A price for the co-host's organisation only, and pricing off for the lead's.
    await t.as(
      ROOT,
      `select public.set_event_service_price('big_screen', null, $1, 'per_event', 700)`,
      [coOrg]
    );
    await t.owner(
      `insert into public.module_org_settings (organisation_id, module, is_on, reason)
       values ($1, 'event_services_pricing', false, 'Free for this partner this year.')`,
      [leadOrg]
    );
    expect(await leadPlace(['timed_run'])).toMatchObject({ total_cents: 0, status: 'paid' });
    expect(await coPlace(['big_screen'])).toMatchObject({ total_cents: 700 });
  });

  it("is only for the co-host's own organisers, and a host that left orders nothing new", async () => {
    await expect(coPlace(['big_screen'], 'invoice', LEAD)).rejects.toThrow(/co-host's organiser/);
    await expect(coPlace(['big_screen'], 'invoice', STRANGER)).rejects.toThrow(
      /co-host's organiser/
    );
    await expect(coMenu(STRANGER)).rejects.toThrow(/co-host's organiser/);
    // The lead host's organisation is never a co-host here.
    await expect(
      t.as(LEAD, `select public.cohost_services_menu($1, $2)`, [comp, leadOrg])
    ).rejects.toThrow(/co-host's organiser/);

    await coPlace(['big_screen']);
    await t.owner(
      `update public.event_cohosts set status = 'left' where competition_id = $1 and organisation_id = $2`,
      [comp, coOrg]
    );
    expect((await coMenu()).order?.status).toBe('awaiting_payment');
    await expect(coPlace(['follow'])).rejects.toThrow(/co-host's organiser/);
    await t.as(CO, `select public.cancel_cohost_services_order($1, $2)`, [comp, coOrg]);
    expect((await coMenu(CO).catch(() => null))?.order ?? null).toBeNull();
  });

  it('shows the back office which orders bill a co-host', async () => {
    await leadPlace(['timed_run']);
    await coPlace(['big_screen']);
    const bo = (
      await one(
        t.as<{ v: { orders: { organisation: string; cohost: boolean }[] } }>(
          ROOT,
          `select public.event_services_back_office() as v`
        )
      )
    ).v;
    expect(bo.orders.map((o) => [o.organisation, o.cohost]).sort()).toEqual([
      ['Maker Trust', true],
      ['Robot League SA', false]
    ]);
  });
});
