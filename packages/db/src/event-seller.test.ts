// The host named as seller (migration 0512; event builder EV-PAY-e2, EV-78): a host's admin saves
// its seller details (audited, no card numbers), a host sells paid tickets only once they are in,
// and every paid ticket on the public card and every paid order names its seller, with Robots For
// All as the platform (and as the seller on our own events).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000041';
const CO = '00000000-0000-4000-8000-000000000042';
const STAFF = '00000000-0000-4000-8000-000000000043';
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
  await t.as(ROOT, `select public.set_organiser_pay_account($1, 'test', $2, false)`, [
    id,
    `acct_${name.slice(0, 4).toLowerCase()}`
  ]);
  return id;
};
const save = (who: string, o: string, name: string, email: string, phone = '', address = '') =>
  t.as(who, `select public.save_seller_details($1, $2, $3, $4, $5)`, [
    o,
    name,
    email,
    phone,
    address
  ]);
const saveType = async (p: Record<string, unknown>) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_ticket_type($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify(p)
      ])
    )
  ).id;
interface Seller {
  robots_for_all: boolean;
  name?: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
}
const publicTickets = async () =>
  (
    await one(
      t.anon<{ v: { name: string; kind: string; seller?: Seller }[] }>(
        `select public.event_tickets($1) as v`,
        [comp]
      )
    )
  ).v;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [CO]: 'co@example.org',
    [STAFF]: 'staff@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, CO, STAFF]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key in ('guest_teams', 'event_payments', 'event_payments_external')`
  );
  leadOrg = await org('Robot League SA', LEAD);
  coOrg = await org('Maker Trust', CO);
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'teacher')`,
    [leadOrg, STAFF]
  );
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [leadOrg]
    )
  ));
  await t.owner(
    `insert into public.event_cohosts (competition_id, organisation_id, status, joined_at)
     values ($1, $2, 'joined', now())`,
    [comp, coOrg]
  );
});

describe('the host named as seller (EV-78)', () => {
  it('only the host’s admin saves its seller details, checked and audited', async () => {
    await expect(save(STAFF, leadOrg, 'League SA', 'sales@league.example')).rejects.toThrow(
      /admin/
    );
    await expect(save(LEAD, leadOrg, 'League SA', 'not an email')).rejects.toThrow();
    await expect(
      save(LEAD, leadOrg, 'League SA', 'sales@league.example', '', 'Card 4111 1111 1111 1111')
    ).rejects.toThrow();
    await save(LEAD, leadOrg, 'League SA', 'Sales@League.example', '011 555 1234', '1 Main Rd');
    const mine = await one(
      t.as<{ v: { seller: Seller | null } }>(LEAD, `select public.my_pay_account($1) as v`, [
        leadOrg
      ])
    );
    expect(mine.v.seller).toEqual(
      expect.objectContaining({
        name: 'League SA',
        email: 'sales@league.example',
        phone: '011 555 1234',
        address: '1 Main Rd'
      })
    );
    const audit = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'payments.seller_details'`
    );
    expect(audit[0]?.n).toBe(1);
  });

  it('paid tickets wait for the seller details, then name the seller per host', async () => {
    const paid = { kind: 'paid', price_cents: 5000, capacity: 20 };
    await expect(saveType({ name: 'Lead seat', ...paid })).rejects.toThrow(
      /add your seller details/
    );
    await expect(saveType({ name: 'Partner seat', host: coOrg, ...paid })).rejects.toThrow(
      /has not added its seller details/
    );
    await save(LEAD, leadOrg, 'League SA', 'sales@league.example');
    await save(CO, coOrg, 'Maker Trust NPC', 'tickets@maker.example', '+27 21 555 0000');
    await saveType({ name: 'Lead seat', ...paid });
    await saveType({ name: 'Partner seat', host: coOrg, ...paid });
    await saveType({ name: 'Free seat', kind: 'free', capacity: 20 });
    const tickets = await publicTickets();
    const byName = Object.fromEntries(tickets.map((x) => [x.name, x]));
    expect(byName['Lead seat']?.seller).toEqual({
      robots_for_all: false,
      name: 'League SA',
      email: 'sales@league.example',
      phone: null,
      address: null
    });
    expect(byName['Partner seat']?.seller).toEqual(
      expect.objectContaining({ name: 'Maker Trust NPC', phone: '+27 21 555 0000' })
    );
    expect(byName['Free seat']?.seller).toBeUndefined();

    // The paid order (the ticket page) names its seller too.
    const partner = tickets.find((x) => x.name === 'Partner seat') as unknown as { id: string };
    const order = await one(
      t.service<{ o: { reference: string; token: string } }>(
        `select public.ticket_order_create($1::jsonb) as o`,
        [
          JSON.stringify({
            type: partner.id,
            seats: 1,
            method: 'card',
            adult: true,
            name: 'Sam Buyer',
            email: 'sam@example.org'
          })
        ]
      )
    );
    const view = await one(
      t.anon<{ v: { seller: Seller } }>(`select public.ticket_order_by_link($1, $2) as v`, [
        order.o.reference,
        order.o.token
      ])
    );
    expect(view.v.seller).toEqual(
      expect.objectContaining({ robots_for_all: false, name: 'Maker Trust NPC' })
    );
  });

  it('Robots For All is the seller on our own events', async () => {
    await t.owner(`update public.competitions set official = true where id = $1`, [comp]);
    const [row] = await t.owner<{ s: Seller }>(`select public.ticket_seller($1, null) as s`, [
      comp
    ]);
    expect(row?.s).toEqual({ robots_for_all: true });
  });

  it('nobody outside reads the seller details table', async () => {
    await save(LEAD, leadOrg, 'League SA', 'sales@league.example');
    await expect(t.as(CO, `select * from public.host_seller_details`)).rejects.toThrow();
    await expect(t.as(CO, `select public.ticket_seller($1, null)`, [comp])).rejects.toThrow();
  });
});
