// No card numbers in free text (migration 0501; event builder EV-75, EV-PAY-e1): the rule, and the
// checks on the free-text columns next to money or sent to people at an event.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const LEAD = '00000000-0000-4000-8000-000000000011';
let t: TestDb;
let comp: string;

// The same cases as apps/web/src/security/card-number.test.ts: the page and the database agree.
const CARDS = [
  '4111 1111 1111 1111',
  'paid with 4111-1111-1111-1111 at the door',
  '5555555555554444',
  'amex 3782 822463 10005',
  '4111111111111111 1226',
  '41111111111111111226'
];
const NOT_CARDS = [
  '',
  'Call 082 555 1234 or 011 222 3333',
  '+27 82 555 1234',
  'Order T-2026-ABC234, invoice INV-2026-ABCDEF',
  'Bank account 62123456789',
  'Refunded on 2026-12-26 2026-12-27',
  '4111 1111 1111 1112',
  '0111 1111 1111 1111 1',
  'R1500 for 25 tickets'
];

beforeEach(async () => {
  t = await TestDb.create({ [LEAD]: 'lead@example.org' });
  await t.as(LEAD, `select public.touch_adult()`);
  const [o] = await t.owner<{ id: string }>(
    `insert into public.organisations (kind, name, province, verified_at, verified_route)
     values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
  );
  const [c] = await t.owner<{ id: string }>(
    `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
       closes_at, invite_code, status, visibility)
     values ($1, 'Robot Day', 'robot_timed', array['4-6'], now() - interval '1 day',
       now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
    [o?.id]
  );
  comp = c?.id ?? '';
});

describe('card numbers in free text (EV-PAY-e1)', () => {
  it('finds card numbers however they are written, and nothing else', async () => {
    for (const s of [...CARDS, ...NOT_CARDS]) {
      const [r] = await t.anon<{ c: boolean }>(`select public.has_card_number($1) as c`, [s]);
      expect(r?.c, s).toBe(CARDS.includes(s));
    }
  });

  it('refuses a card number in a door note, a donation note or an announcement', async () => {
    const cash = (note: string) =>
      t.owner(
        `insert into public.door_cash_entries (competition_id, user_id, desk, day, kind,
           amount_cents, note, client_id, at)
         values ($1, $2, 'Desk 1', current_date, 'in', 5000, $3, gen_random_uuid(), now())`,
        [comp, LEAD, note]
      );
    await expect(cash('Float from the office, call 082 555 1234')).resolves.toBeDefined();
    await expect(cash('Buyer card 4111 1111 1111 1111 exp 12/26')).rejects.toThrow(
      /door_cash_entries_note_no_card/
    );
    await expect(
      t.owner(`update public.competitions set donation_note = $2 where id = $1`, [
        comp,
        'Give by card 5555 5555 5555 4444'
      ])
    ).rejects.toThrow(/competitions_donation_note_no_card/);
    await expect(
      t.owner(`insert into public.event_announcements (competition_id, body) values ($1, $2)`, [
        comp,
        'Pay 4111-1111-1111-1111'
      ])
    ).rejects.toThrow(/event_announcements_body_no_card/);
  });

  it('checks every free-text column it names', async () => {
    const rows = await t.owner<{ conname: string; convalidated: boolean }>(
      `select conname, convalidated from pg_constraint where conname like '%\\_no\\_card'`
    );
    expect(rows.map((r) => r.conname).sort()).toEqual(
      [
        'competitions_donation_note_no_card',
        'door_cash_entries_note_no_card',
        'door_cashups_explanation_no_card',
        'event_announcements_body_no_card',
        'event_merch_items_about_no_card',
        'event_merch_items_name_no_card',
        'event_sponsor_packages_name_no_card',
        'event_voice_announcements_body_no_card',
        'ticket_orders_buyer_name_no_card',
        'ticket_orders_door_note_no_card',
        'ticket_refunds_note_no_card',
        'ticket_transfers_name_no_card',
        'ticket_types_name_no_card',
        'ticket_waitlist_name_no_card'
      ].sort()
    );
  });
});
