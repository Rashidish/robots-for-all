// No card numbers in free text (migration 0502; event builder EV-75, EV-PAY-e1): has_card_number
// finds 13 to 19 digits that pass the Luhn check, and the trigger refuses them in the event's
// free-text fields, the Talk to us form and the rest, on insert and on update.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;

const has = async (text: string | null) => {
  const [row] = await t.anon<{ v: boolean }>(`select public.has_card_number($1) as v`, [text]);
  return row?.v;
};

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
});

describe('card numbers in free text', () => {
  it('finds card numbers the same way as the site', async () => {
    expect(await has('4111111111111111')).toBe(true);
    expect(await has('Pay with 4111 1111 1111 1111 please')).toBe(true);
    expect(await has('card: 5500-0000-0000-0004')).toBe(true);
    expect(await has('Amex 378282246310005')).toBe(true);
    expect(await has(null)).toBe(false);
    expect(await has('Call 082 555 1234 or 011 555 1234')).toBe(false);
    expect(await has('Invoice INV-2026-000123, account 62012345678')).toBe(false);
    expect(await has('4111111111111112')).toBe(false);
    expect(await has('41111111111111111111111')).toBe(false);
    expect(await has('4111  1111  1111  1111')).toBe(false);
  });

  it('refuses them in the Talk to us form', async () => {
    await t.as(ROOT, `select public.record_legal_signoff('partner_enquiries', 'Signed off')`);
    await t.as(ROOT, `select public.set_legal_switch('partner_enquiries', true)`);
    const send = (message: string) =>
      t.anon(
        `select public.submit_partner_enquiry('Hope Foundation', 'Lindiwe', 'grants@example.org',
           'GP', 12, $1, '1.0')`,
        [message]
      );
    await expect(send('Our card is 4111 1111 1111 1111')).rejects.toThrow(/no card numbers/);
    await send('Six centres, call 082 555 1234');
    const rows = await t.owner(`select message from public.partner_enquiries`);
    expect(rows).toHaveLength(1);
  });

  it('refuses them in an event description, on insert and on update', async () => {
    const [org] = await t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
    );
    const make = (description: string) =>
      t.owner<{ id: string }>(
        `insert into public.competitions (organisation_id, name, description, format, brackets,
           opens_at, closes_at, invite_code)
         values ($1, 'Maze day', $2, 'robot_timed', '{4-6}', now(), now() + interval '1 day',
           'BCDFGHJK') returning id`,
        [org?.id, description]
      );
    await expect(make('Pay 4111111111111111 at the door')).rejects.toThrow(/no card numbers/);
    const [comp] = await make('Bring your robot and R20');
    await expect(
      t.owner(`update public.competitions set description = $2 where id = $1`, [
        comp?.id,
        'Card 5500 0000 0000 0004'
      ])
    ).rejects.toThrow(/no card numbers/);
    await expect(
      t.owner(`update public.competitions set extra_terms = $2 where id = $1`, [
        comp?.id,
        'Pay with card 378282246310005 to enter, terms apply here.'
      ])
    ).rejects.toThrow(/no card numbers/);
    // Other columns change as before.
    await t.owner(`update public.competitions set name = 'Maze day two' where id = $1`, [comp?.id]);
  });

  it('is on every free-text field it names', async () => {
    const rows = await t.owner<{ table: string }>(
      `select c.relname as table from pg_trigger g join pg_class c on c.oid = g.tgrelid
        where g.tgname like '%no_card_numbers' order by 1`
    );
    expect(rows.map((r) => r.table)).toEqual([
      'competition_teams',
      'competitions',
      'door_cash_entries',
      'event_feedback_answers',
      'event_merch_items',
      'event_sessions',
      'event_stands',
      'live_questions',
      'partner_enquiries',
      'shared_event_templates',
      'ticket_refunds'
    ]);
  });
});
