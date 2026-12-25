// Hosts link their own payment accounts (migration 0471; event builder EV-PAY-b, EV-72, EV-77):
// an admin of a verified event organiser or foundation links its own account through the shop
// service, which alone stores the encrypted keys; the admins see what is linked and remove it.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000021';
const STAFF = '00000000-0000-4000-8000-000000000022';
const STRANGER = '00000000-0000-4000-8000-000000000023';
let t: TestDb;
let org: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const CIPHER = 'Q2lwaGVydGV4dEJ5VGhlU2hvcA==';
const IV = 'AAAAAAAAAAAAAAAA';
const link = (
  who: string,
  provider = 'payfast',
  account = '10000100',
  cipher: string | null = CIPHER
) =>
  t.service(`select public.shop_link_host_account($1, $2, $3, $4, $5, $6, 1)`, [
    who,
    org,
    provider,
    account,
    cipher,
    cipher ? IV : null
  ]);
const mine = async (who: string) =>
  (
    await one(
      t.as<{ v: Record<string, unknown> }>(who, `select public.my_pay_account($1) as v`, [org])
    )
  ).v;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [STAFF]: 'staff@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, STAFF, STRANGER]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now() where key = 'guest_teams'`
  );
  ({ id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('organiser', 'Robot League SA', 'Gauteng', now(), 'official_email') returning id`
    )
  ));
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role)
     values ($1, $2, 'admin'), ($1, $3, 'teacher')`,
    [org, ADMIN, STAFF]
  );
});

describe('hosts link their own payment accounts', () => {
  it('the admin links through the shop service; only the shop service reads the keys', async () => {
    const before = await mine(ADMIN);
    expect(before).toMatchObject({ may_link: true, account: null });
    // The test provider is never offered to hosts.
    expect((before.providers as { id: string }[]).map((p) => p.id)).toEqual([
      'payfast',
      'paystack'
    ]);

    await link(ADMIN);
    expect(await mine(ADMIN)).toMatchObject({
      account: { provider: 'payfast', name: 'PayFast', hint: '0100', keys: true, on: true }
    });
    // The keys: to the shop service only, never to the admin or anyone signed in.
    const keys = await one(
      t.service<{ k: Record<string, unknown> }>(`select public.shop_host_keys($1) as k`, [org])
    );
    expect(keys.k).toMatchObject({
      provider: 'payfast',
      ciphertext: CIPHER,
      iv: IV,
      key_version: 1
    });
    await expect(t.as(ADMIN, `select public.shop_host_keys($1)`, [org])).rejects.toThrow(
      /permission denied/
    );
    await expect(t.as(ADMIN, `select * from public.host_pay_keys`)).rejects.toThrow(
      /permission denied/
    );
    await expect(
      t.as(
        ADMIN,
        `select public.shop_link_host_account($1, $2, 'payfast', '10000100', null, null, 1)`,
        [ADMIN, org]
      )
    ).rejects.toThrow(/permission denied/);
    // The audit names the provider, never the keys or the reference.
    const audit = await t.owner<{ after: Record<string, unknown> }>(
      `select after from public.audit_log where action = 'tickets.host_account'`
    );
    expect(audit[0]?.after).toEqual({ provider: 'payfast', linked: true, keys: true });
    expect(JSON.stringify(audit)).not.toContain('10000100');
  });

  it('only an admin of a verified organiser or foundation, with a provider open to it', async () => {
    await expect(link(STAFF)).rejects.toThrow(/admin/);
    await expect(link(STRANGER)).rejects.toThrow(/admin/);
    await expect(mine(STAFF)).rejects.toThrow(/admin/);
    await expect(link(ADMIN, 'nopay')).rejects.toThrow(/not open/);
    await expect(link(ADMIN, 'payfast', 'ab')).rejects.toThrow(/reference/);
    // Switched off for organisers: not offered, not linked.
    await t.as(ROOT, `select public.set_payment_provider('paystack', true, '{organiser}')`);
    expect(((await mine(ADMIN)).providers as { id: string }[]).map((p) => p.id)).toEqual([
      'payfast'
    ]);
    await expect(link(ADMIN, 'paystack', ['pk', 'test', 'X'.repeat(21)].join('_'))).rejects.toThrow(
      /not open/
    );
    // Not verified yet: nothing to link.
    await t.owner(
      `update public.organisations set verified_at = null, verified_route = null where id = $1`,
      [org]
    );
    expect(await mine(ADMIN)).toMatchObject({ may_link: false });
    await expect(link(ADMIN)).rejects.toThrow(/verified/);
    // A club takes no money for events.
    const school = await one(
      t.owner<{ id: string }>(
        `insert into public.organisations (kind, name, province) values ('club', 'Thuto Robot Club', 'Gauteng')
         returning id`
      )
    );
    await t.owner(
      `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
      [school.id, ADMIN]
    );
    await expect(
      t.service(
        `select public.shop_link_host_account($1, $2, 'payfast', '10000100', null, null, 1)`,
        [ADMIN, school.id]
      )
    ).rejects.toThrow(/organisers and foundations/);
  });

  it('a changed account drops the old keys; the admin removes the account and its keys', async () => {
    await link(ADMIN);
    // The owner relinks from the back office with another reference: the old keys go.
    await t.as(ROOT, `select public.set_organiser_pay_account($1, 'payfast', '10000200', false)`, [
      org
    ]);
    expect(await mine(ADMIN)).toMatchObject({ account: { hint: '0200', keys: false } });
    await link(ADMIN, 'payfast', '10000200');
    expect(await mine(ADMIN)).toMatchObject({ account: { keys: true } });

    await expect(t.as(STAFF, `select public.unlink_my_pay_account($1)`, [org])).rejects.toThrow(
      /admin/
    );
    await t.as(ADMIN, `select public.unlink_my_pay_account($1)`, [org]);
    expect(await mine(ADMIN)).toMatchObject({ account: null });
    const left = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.host_pay_keys where organisation_id = $1`,
      [org]
    );
    expect(left[0]?.n).toBe(0);
    const audit = await t.owner<{ after: Record<string, unknown> }>(
      `select after from public.audit_log where action = 'tickets.host_account' order by id desc limit 1`
    );
    expect(audit[0]?.after).toEqual({ provider: 'payfast', linked: false });
    // Without an account the host sells free tickets only.
    await t.owner(
      `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
        where key in ('event_payments', 'event_payments_external')`
    );
    const ext = await one(
      t.owner<{ id: string }>(
        `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
           closes_at, invite_code, status, visibility)
         values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
           now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
        [org]
      )
    );
    const block = await one(
      t.owner<{ b: string | null }>(`select public.ticket_charge_block($1) as b`, [ext.id])
    );
    expect(block.b).toMatch(/link your payment account/);
  });
});
