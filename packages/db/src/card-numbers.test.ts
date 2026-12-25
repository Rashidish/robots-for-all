// No card numbers in the free text around event money (migration 0471; event builder EV-75,
// EV-PAY-e1): 13 to 19 digits that pass the Luhn check are refused as rows are written, whichever
// page or service writes them. Other long numbers (phone numbers, order counts) are fine.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const has = async (text: string | null) =>
  (await one(t.owner<{ v: boolean }>(`select public.has_card_number($1) as v`, [text]))).v;

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      ROOT,
      `select public.save_official_competition(null, 'Rhino Run', 'A line race for everyone.',
         'robot_timed'::public.competition_format, null, array['4-6'], $1::timestamptz,
         $2::timestamptz, 1, 3, 3) as id`,
      [inDays(-1), inDays(10)]
    )
  ));
});

describe('card numbers in free text', () => {
  it('finds 13 to 19 digits that pass Luhn, with spaces or dashes, and nothing else', async () => {
    expect(await has('4111 1111 1111 1111')).toBe(true);
    expect(await has('card 4111-1111-1111-1111 exp 12/29')).toBe(true);
    expect(await has('paid with 5500005555555559')).toBe(true);
    expect(await has('Amex 378282246310005 ok')).toBe(true);
    // Not Luhn, too short, or ordinary numbers.
    expect(await has('4111 1111 1111 1112')).toBe(false);
    expect(await has('call 082 555 1234')).toBe(false);
    expect(await has('Slip 000123, 3 seats, R450')).toBe(false);
    expect(await has('')).toBe(false);
    expect(await has(null)).toBe(false);
  });

  it('refuses a card number in ticket names, door notes, cash notes and merchandise', async () => {
    await expect(
      t.as(ROOT, `select public.save_ticket_type($1, null, $2::jsonb)`, [
        comp,
        JSON.stringify({ name: 'Seat 4111111111111111', kind: 'free', capacity: 3 })
      ])
    ).rejects.toThrow(/no card numbers/);
    const type = await one(
      t.as<{ id: string }>(ROOT, `select public.save_ticket_type($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify({ name: 'Spectator', kind: 'free', capacity: 3 })
      ])
    );
    const order = (note: string) =>
      t.owner(
        `insert into public.ticket_orders (reference, competition_id, ticket_type_id, buyer_name,
           buyer_email, seats, unit_cents, total_cents, pay_method, status, door_note)
         values (public.new_ticket_reference(), $1, $2, 'Door sale', 'a@example.org', 1, 0, 0,
           'free', 'paid', $3)`,
        [comp, type.id, note]
      );
    await expect(order('card 4111 1111 1111 1111')).rejects.toThrow(/no card numbers/);
    await order('slip 00042');
    await expect(
      t.owner(
        `insert into public.door_cash_entries (competition_id, user_id, desk, day, kind,
           amount_cents, note, client_id, at)
         values ($1, $2, 'Gate', current_date, 'out', 5000, 'to safe 5500-0055-5555-5559',
           gen_random_uuid(), now())`,
        [comp, ROOT]
      )
    ).rejects.toThrow(/no card numbers/);
    await expect(
      t.owner(
        `insert into public.event_merch_items (competition_id, name, about, price_cents)
         values ($1, 'Cap', 'pay 378282246310005', 5000)`,
        [comp]
      )
    ).rejects.toThrow(/no card numbers/);
    await expect(
      t.owner(`update public.competitions set donation_note = $2 where id = $1`, [
        comp,
        'EFT or 4111111111111111'
      ])
    ).rejects.toThrow(/no card numbers/);
    await t.owner(`update public.competitions set donation_note = $2 where id = $1`, [
      comp,
      'For robot kits at Sunrise Primary'
    ]);
  });
});
