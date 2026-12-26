// No card numbers in free text (migration 0506; event builder EV-75, EV-PAY-e1): the one check
// for card-like numbers, typed notes and messages refused, mail kept with the number masked.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
});

const has = async (text: string) =>
  (await t.anon<{ v: boolean }>(`select public.has_card_number($1) as v`, [text]))[0]?.v;

describe('card numbers in free text', () => {
  it('finds card numbers written in the usual ways', async () => {
    expect(await has('4111111111111111')).toBe(true);
    expect(await has('my card is 4111 1111 1111 1111 thanks')).toBe(true);
    expect(await has('5500-0000-0000-0004')).toBe(true);
    expect(await has('amex 3782 822463 10005')).toBe(true);
    expect(await has('4111 1111 1111 1111 123')).toBe(true);
  });

  it('leaves ordinary notes alone', async () => {
    expect(await has('Paid R50 cash at 14:30, change R20')).toBe(false);
    expect(await has('Call 082 555 1234')).toBe(false);
    expect(await has('4111 1111 1111 1112')).toBe(false);
    expect(await has('0000 0000 0000 0000')).toBe(false);
    expect(await has('Reference INV-2026-000123')).toBe(false);
    expect(await has('')).toBe(false);
  });

  it('refuses a typed note with a card number, keeps one without', async () => {
    const add = (message: string) =>
      t.owner(
        `insert into public.partner_enquiries
           (organisation, contact_name, contact, province, centres, message, consent_version)
         values ('Hope Foundation', 'Lindiwe', 'grants@example.org', 'GP', 3, $1, '1.0')`,
        [message]
      );
    await expect(add('Please bill card 4111 1111 1111 1111')).rejects.toThrow(/no card numbers/);
    await add('Six centres in Soweto, call 011 555 0123');
    const rows = await t.owner(`select message from public.partner_enquiries`);
    expect(rows).toHaveLength(1);
  });

  it('keeps mail with the card number masked', async () => {
    await t.owner(
      `insert into public.mail_inbox (mailbox, sender_domain, subject, body_type, body)
       values ('funding', 'example.org', 'Card 4111-1111-1111-1111', 'text',
               'Please charge 5500 0000 0000 0004, ref 2026-12-26.')`
    );
    const [mail] = await t.owner<{ subject: string; body: string }>(
      `select subject, body from public.mail_inbox`
    );
    expect(mail?.subject).toBe('Card [card number removed]');
    expect(mail?.body).toBe('Please charge [card number removed], ref 2026-12-26.');
  });
});
