// One host per ticket type on co-hosted events (migration 0472; event builder EV-PAY-c1, EV-73):
// the type's host is chosen when it is made and kept, its money goes only to that host's own
// account, and each host's own account and provider decide whether its types may charge.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const CO = '00000000-0000-4000-8000-000000000032';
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
const saveType = async (p: Record<string, unknown>, id: string | null = null) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_ticket_type($1, $2, $3::jsonb) as id`, [
        comp,
        id,
        JSON.stringify(p)
      ])
    )
  ).id;
const account = async (o: string, ref: string) => {
  await t.as(ROOT, `select public.set_organiser_pay_account($1, 'test', $2, false)`, [o, ref]);
  // EV-PAY-e2: a host sells paid tickets once its seller details are in.
  await t.owner(
    `insert into public.host_seller_details (organisation_id, trading_name, email) values ($1, 'Seller', 'sales@example.org') on conflict do nothing`,
    [o]
  );
};
const order = async (type: string) =>
  (
    await one(
      t.service<{ o: { payee: { account: string } | null; fee_cents: number } }>(
        `select public.ticket_order_create($1::jsonb) as o`,
        [
          JSON.stringify({
            type,
            seats: 1,
            method: 'card',
            adult: true,
            name: 'Sam Buyer',
            email: 'sam@example.org'
          })
        ]
      )
    )
  ).o;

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

describe('co-hosts’ ticket types', () => {
  it('a co-host’s paid type needs the co-host’s own account, not the lead’s', async () => {
    const paid = { kind: 'paid', price_cents: 5000, capacity: 20 };
    await expect(saveType({ name: 'Lead seat', ...paid })).rejects.toThrow(/link your payment/);
    await expect(saveType({ name: 'Partner seat', host: coOrg, ...paid })).rejects.toThrow(
      /has not linked its payment account/
    );
    await account(coOrg, 'acct_cohost');
    const partner = await saveType({ name: 'Partner seat', host: coOrg, ...paid });
    // The setup names each host and why it can't charge.
    const setup = await one(
      t.as<{ v: { hosts: { id: string; lead: boolean; charge_block: string | null }[] } }>(
        LEAD,
        `select public.event_ticket_setup($1) as v`,
        [comp]
      )
    );
    expect(setup.v.hosts).toEqual([
      expect.objectContaining({
        id: leadOrg,
        lead: true,
        charge_block: 'link your payment account first'
      }),
      expect.objectContaining({ id: coOrg, lead: false, charge_block: null })
    ]);
    // On sale to the public (without naming the host), and its money to the co-host only.
    const list = await one(
      t.anon<{ v: Record<string, unknown>[] }>(`select public.event_tickets($1) as v`, [comp])
    );
    expect(list.v.map((x) => x.id)).toEqual([partner]);
    expect(list.v[0]).not.toHaveProperty('host');
    // The lead host's own booking fee is the lead's money: not on the co-host's tickets.
    await t.as(LEAD, `select public.set_host_booking_fee($1, 750)`, [comp]);
    const o = await order(partner);
    expect(o.payee).toMatchObject({ account: 'acct_cohost' });
    expect(o.fee_cents).toBe(0);
    // The lead's own type pays the lead.
    await account(leadOrg, 'acct_lead');
    const lead = await saveType({ name: 'Lead seat', ...paid });
    const l = await order(lead);
    expect(l.payee).toMatchObject({ account: 'acct_lead' });
    expect(l.fee_cents).toBe(750);
  });

  it('the host is a joined co-host, chosen once and kept; a co-host who leaves stops selling', async () => {
    await account(coOrg, 'acct_cohost');
    const other = await one(
      t.owner<{ id: string }>(
        `insert into public.organisations (kind, name, province) values ('club', 'Thuto Club', 'Gauteng')
         returning id`
      )
    );
    await expect(
      saveType({ name: 'Seat', kind: 'free', capacity: 20, host: other.id })
    ).rejects.toThrow(/co-host of this event/);
    // Naming the lead host is the same as naming none.
    const mine = await saveType({ name: 'Seat', kind: 'free', capacity: 20, host: leadOrg });
    const hosts = await t.owner<{ host_org: string | null }>(
      `select host_org from public.ticket_types where id = $1`,
      [mine]
    );
    expect(hosts[0]?.host_org).toBeNull();
    const partner = await saveType({
      name: 'Partner seat',
      kind: 'paid',
      price_cents: 5000,
      capacity: 20,
      host: coOrg
    });
    // Editing keeps the host, whatever is sent.
    await saveType(
      { name: 'Partner seat', kind: 'paid', price_cents: 6000, capacity: 20, host: null },
      partner
    );
    const kept = await t.owner<{ host_org: string | null; price_cents: number }>(
      `select host_org, price_cents from public.ticket_types where id = $1`,
      [partner]
    );
    expect(kept[0]).toEqual({ host_org: coOrg, price_cents: 6000 });
    await expect(
      t.owner(`update public.ticket_types set host_org = null where id = $1`, [partner])
    ).rejects.toThrow(/keeps its host/);
    // The co-host leaves: its paid tickets are no longer sold.
    await t.owner(
      `update public.event_cohosts set status = 'left' where competition_id = $1 and organisation_id = $2`,
      [comp, coOrg]
    );
    const block = await one(
      t.owner<{ b: string | null }>(`select public.ticket_type_block($1) as b`, [partner])
    );
    expect(block.b).toMatch(/no longer on the event/);
    await expect(order(partner)).rejects.toThrow(/no longer on the event/);
  });

  it('a co-host’s provider is checked for the co-host’s own kind', async () => {
    await account(coOrg, 'acct_cohost');
    const partner = await saveType({
      name: 'Partner seat',
      kind: 'paid',
      price_cents: 5000,
      capacity: 20,
      host: coOrg
    });
    await t.as(ROOT, `select public.set_payment_provider('test', true, '{organiser}')`);
    const block = await one(
      t.owner<{ b: string | null }>(`select public.ticket_type_block($1) as b`, [partner])
    );
    expect(block.b).toMatch(/switched off/);
  });
});
