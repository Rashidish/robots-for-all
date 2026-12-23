// Access and profile AP-b4a (migration 0398): whether an adult's one-time code may go by WhatsApp.
// Off while the accounts.whatsapp_code sub-switch is switched off; at most 5 codes an hour and 10 a day to
// a number; only a hash of the number is kept; only the service role may ask.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ADULT = '00000000-0000-4000-8000-000000000011';
let t: TestDb;

const may = async (phone: string) =>
  (await t.service<{ ok: boolean }>(`select public.whatsapp_code_may_send($1) as ok`, [phone]))[0]
    ?.ok;
const switchOff = () =>
  t.owner(
    `insert into public.module_sub_values (sub, level, is_on, reason)
     values ('accounts.whatsapp_code', 'platform', false, 'Off for the test')`
  );

beforeEach(async () => {
  t = await TestDb.create({ [ADULT]: 'adult@example.org' });
});

describe('WhatsApp codes for adults (AP-b4a)', () => {
  it('sends nothing while the switch is off', async () => {
    await switchOff();
    expect(await may('27821234567')).toBe(false);
    expect(await t.owner(`select 1 from public.whatsapp_code_sends`)).toHaveLength(0);
  });

  it('allows 5 codes an hour to one number, others still go, and keeps only a hash', async () => {
    for (let i = 0; i < 5; i++) expect(await may('+27 82 123 4567')).toBe(true);
    expect(await may('27821234567')).toBe(false);
    expect(await may('27831234567')).toBe(true);
    const rows = await t.owner<{ phone_hash: string }>(
      `select phone_hash from public.whatsapp_code_sends`
    );
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.phone_hash))).toBe(true);
    expect(JSON.stringify(rows)).not.toContain('821234567');
  });

  it('allows 10 a day, and forgets sends older than a day', async () => {
    for (let i = 0; i < 5; i++) expect(await may('27821234567')).toBe(true);
    // Earlier today: those five no longer count for the hour, but do for the day.
    await t.owner(`update public.whatsapp_code_sends set sent_at = now() - interval '2 hours'`);
    for (let i = 0; i < 5; i++) expect(await may('27821234567')).toBe(true);
    await t.owner(`update public.whatsapp_code_sends set sent_at = now() - interval '3 hours'`);
    expect(await may('27821234567')).toBe(false);
    await t.owner(`update public.whatsapp_code_sends set sent_at = now() - interval '25 hours'`);
    expect(await may('27821234567')).toBe(true);
    expect(await t.owner(`select 1 from public.whatsapp_code_sends`)).toHaveLength(1);
  });

  it('refuses something that is not a number', async () => {
    expect(await may('12')).toBe(false);
    expect(await may('')).toBe(false);
  });

  it('is for the service role only, and the sends are closed to app roles', async () => {
    await expect(
      t.as(ADULT, `select public.whatsapp_code_may_send('27821234567')`)
    ).rejects.toThrow(/permission denied/);
    await expect(t.anon(`select public.whatsapp_code_may_send('27821234567')`)).rejects.toThrow(
      /permission denied/
    );
    await expect(t.as(ADULT, `select * from public.whatsapp_code_sends`)).rejects.toThrow(
      /permission denied/
    );
  });
});
