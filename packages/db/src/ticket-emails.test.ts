// Ticket emails (migration 0480; event builder EV-41): each paid order's own link is due to the
// buyer's email once; orders still waiting for payment, cancelled and sponsors' orders are not.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const BUYER = '00000000-0000-4000-8000-000000000012';
const STRANGER = '00000000-0000-4000-8000-000000000013';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

interface Order {
  reference: string;
  token: string;
  status: string;
  total_cents: number;
  fee_cents: number;
  fee_by: string;
  payee: { provider: string; account: string } | null;
}
const order = async (p: Record<string, unknown>) =>
  (
    await one(
      t.service<{ o: Order }>(`select public.ticket_order_create($1::jsonb) as o`, [
        JSON.stringify({ adult: true, name: 'Sam Buyer', email: 'sam@example.org', ...p })
      ])
    )
  ).o;
const saveType = async (who: string, c: string, p: Record<string, unknown>) =>
  (
    await one(
      t.as<{ id: string }>(who, `select public.save_ticket_type($1, null, $2::jsonb) as id`, [
        c,
        JSON.stringify(p)
      ])
    )
  ).id;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [BUYER]: 'sam@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, BUYER, STRANGER]) await t.as(u, `select public.touch_adult()`);
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      ROOT,
      `select public.save_official_competition(null, 'Rhino Run', 'A line race for everyone.',
         'robot_timed'::public.competition_format, null, array['4-6'], $1::timestamptz,
         $2::timestamptz, 1, 3, 3) as id`,
      [inDays(-1), inDays(10)]
    )
  ));
  await t.as(ROOT, `select public.set_official_competition_status($1, 'open')`, [comp]);
});

interface Due {
  id: string;
  reference: string;
  token: string;
  email: string;
  name: string;
  event: string;
  seats: number;
}
const due = () => t.service<Due>(`select * from public.ticket_mail_due(25)`);

describe('ticket emails', () => {
  it('a paid order is due once, with its link, name, event and seats', async () => {
    const type = await saveType(ROOT, comp, { name: 'Spectator', kind: 'free', capacity: 50 });
    const o = await order({ type, seats: 2, method: 'free' });
    const rows = await due();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      reference: o.reference,
      token: o.token,
      email: 'sam@example.org',
      name: 'Sam Buyer',
      event: 'Rhino Run',
      seats: 2
    });
    await t.service(`select public.ticket_mail_sent($1)`, [rows[0]?.id]);
    await t.service(`select public.ticket_mail_sent($1)`, [rows[0]?.id]);
    expect(await due()).toEqual([]);
  });

  it('an order waiting for payment, or paid long ago, is not due', async () => {
    const type = await saveType(ROOT, comp, { name: 'Spectator', kind: 'free', capacity: 50 });
    const o = await order({ type, seats: 1, method: 'free' });
    await t.owner(
      `update public.ticket_orders set status = 'awaiting_payment' where reference = $1`,
      [o.reference]
    );
    expect(await due()).toEqual([]);
    await t.owner(
      `update public.ticket_orders set status = 'paid', paid_at = now() - interval '3 days'
        where reference = $1`,
      [o.reference]
    );
    expect(await due()).toEqual([]);
  });

  it('only the service may read or mark them', async () => {
    await expect(t.as(BUYER, `select * from public.ticket_mail_due(25)`)).rejects.toThrow(
      /permission denied/
    );
    await expect(t.anon(`select * from public.ticket_mail_due(25)`)).rejects.toThrow(
      /permission denied/
    );
    await expect(
      t.as(STRANGER, `select public.ticket_mail_sent(gen_random_uuid())`)
    ).rejects.toThrow(/permission denied/);
  });
});
