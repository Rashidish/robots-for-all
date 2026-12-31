// Access and profile AP-b4b1 (migration 0400): an adult with only a phone number gets the dormancy
// warnings by WhatsApp; the email warnings skip them; counted the same way; service role only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const EMAIL_ADULT = '00000000-0000-4000-8000-000000000011';
const PHONE_ADULT = '00000000-0000-4000-8000-000000000021';
const EMPTY_EMAIL = '00000000-0000-4000-8000-000000000031';
let t: TestDb;

const dormant = (user: string, months = '10 months 1 day') =>
  t.owner(`update public.adults set last_seen_at = now() - $2::interval where user_id = $1`, [
    user,
    months
  ]);
const whatsappDue = () =>
  t.service<{ user_id: string; months: number; phone: string }>(
    `select user_id, months, phone from public.dormancy_whatsapp_due()`
  );

beforeEach(async () => {
  t = await TestDb.create({ [EMAIL_ADULT]: 'adult@example.org' });
  // Supabase keeps a phone-only adult's email as null or an empty string, the number without "+".
  await t.owner(`insert into auth.users (id, email, phone) values ($1, null, '27821234567')`, [
    PHONE_ADULT
  ]);
  await t.owner(`insert into auth.users (id, email, phone) values ($1, '', '27831234567')`, [
    EMPTY_EMAIL
  ]);
  for (const u of [EMAIL_ADULT, PHONE_ADULT, EMPTY_EMAIL])
    await t.as(u, `select public.touch_adult()`);
});

describe('dormancy warnings on WhatsApp (AP-b4b1)', () => {
  it('lists only adults with no email but a phone number, in international form', async () => {
    expect(await whatsappDue()).toEqual([]);
    for (const u of [EMAIL_ADULT, PHONE_ADULT, EMPTY_EMAIL]) await dormant(u);
    expect(await whatsappDue()).toEqual([
      { user_id: PHONE_ADULT, months: 10, phone: '+27821234567' },
      { user_id: EMPTY_EMAIL, months: 10, phone: '+27831234567' }
    ]);
    expect(await t.service(`select email from public.dormancy_warnings_due()`)).toEqual([
      { email: 'adult@example.org' }
    ]);
  });

  it('counts a sent warning, then gives the 11-month one, never more than two', async () => {
    await dormant(PHONE_ADULT);
    await t.service(`select public.dormancy_notice_sent($1)`, [PHONE_ADULT]);
    expect(await whatsappDue()).toEqual([]);
    // A few days past 11 months: "10 months - 30 days" can land 2 days later than "11 months" at a
    // month's end (on 31 December, 29 January against 30 January).
    await dormant(PHONE_ADULT, '11 months 5 days');
    expect((await whatsappDue()).map((r) => r.months)).toEqual([11]);
    await t.service(`select public.dormancy_notice_sent($1)`, [PHONE_ADULT]);
    await dormant(PHONE_ADULT, '11 months 20 days');
    expect(await whatsappDue()).toEqual([]);
  });

  it('skips accounts already due for deletion and numbers that are not numbers', async () => {
    await dormant(PHONE_ADULT);
    await dormant(EMPTY_EMAIL);
    await t.owner(`update public.adults set deletion_due_at = now() where user_id = $1`, [
      PHONE_ADULT
    ]);
    await t.owner(`update auth.users set phone = '' where id = $1`, [EMPTY_EMAIL]);
    expect(await whatsappDue()).toEqual([]);
  });

  it('starts again after the adult signs in', async () => {
    await dormant(PHONE_ADULT);
    await t.service(`select public.dormancy_notice_sent($1)`, [PHONE_ADULT]);
    await t.as(PHONE_ADULT, `select public.touch_adult()`);
    expect(await whatsappDue()).toEqual([]);
    await dormant(PHONE_ADULT);
    expect((await whatsappDue()).map((r) => r.months)).toEqual([10]);
  });

  it('is for the service only', async () => {
    await expect(t.as(PHONE_ADULT, `select * from public.dormancy_whatsapp_due()`)).rejects.toThrow(
      /permission denied/
    );
  });
});
