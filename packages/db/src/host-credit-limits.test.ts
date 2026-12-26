// A credit limit per organiser (migration 0491; event builder EV-PAY-d2a, EV-79): an order by
// invoice that would take the host's open invoices over its limit is refused (card still works);
// the cart sees the credit left, the host's own waiting order on the event given back.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000051';
const CO = '00000000-0000-4000-8000-000000000052';
const MANAGER = '00000000-0000-4000-8000-000000000053';
let t: TestDb;
let comp: string;
let leadOrg: string;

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
  comp = await event('League Day', leadOrg);
  await t.owner(
    `update public.module_kind_defaults set is_on = true
      where module = 'event_services_pricing' and kind = 'organiser'`
  );
  await t.as(ROOT, `select public.set_event_service('timed_run', true, 'per_event', 5000)`);
});

interface Menu {
  invoice_left_cents: number | null;
}
const menuLeft = async (c = comp) =>
  (await one(t.as<{ m: Menu }>(LEAD, `select public.event_services_menu($1) as m`, [c]))).m
    .invoice_left_cents;

describe('the credit limit (EV-79)', () => {
  it('an order by invoice must fit in the credit left; card still works', async () => {
    expect(await menuLeft()).toBeNull();
    await expect(
      t.as(MANAGER, `select public.set_host_credit_limit($1, 8000)`, [leadOrg])
    ).rejects.toThrow(/owner/);
    await t.as(ROOT, `select public.set_host_credit_limit($1, 8000)`, [leadOrg]);
    expect(await menuLeft()).toBe(8000);

    await place('invoice');
    // Its own waiting order is given back: changing it doesn't count it twice.
    expect(await menuLeft()).toBe(8000);
    await place('invoice');

    const other = await event('Second Day', leadOrg);
    expect(await menuLeft(other)).toBe(3000);
    await expect(place('invoice', other)).rejects.toThrow(/credit limit/);
    const card = await place('card', other);
    expect(card.method).toBe('card');

    const [b] = await t.as<{
      b: { organisation: string; limit_cents: number; owed_cents: number }[];
    }>(MANAGER, `select public.host_credit_limits_back_office() as b`);
    expect(b?.b).toEqual([
      expect.objectContaining({
        organisation: 'Robot League SA',
        limit_cents: 8000,
        owed_cents: 5000
      })
    ]);

    // Paying what it owes frees the credit; no limit means no check.
    const [inv] = await t.owner<{ number: string }>(
      `select number from public.host_invoices where status = 'open'`
    );
    await t.as(ROOT, `select public.mark_host_invoice_paid($1)`, [inv?.number]);
    await t.as(LEAD, `select public.cancel_event_services_order($1)`, [other]);
    await place('invoice', other);
    await t.as(ROOT, `select public.set_host_credit_limit($1, null)`, [leadOrg]);
    expect(await menuLeft(other)).toBeNull();
    const [n] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'events.credit_limit'`
    );
    expect(n?.n).toBe(2);
  });
});
