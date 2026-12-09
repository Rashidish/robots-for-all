// Newsletter on WhatsApp (NL-a2b, migration 0136): the same switch and rules as email; only the
// "Yes, subscribe" button from the same number starts it, and STOP suppresses the number (a hash).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;

const subscribe = (phone: string, adult = true) =>
  t.anon(`select public.newsletter_subscribe_whatsapp($1, $2, 'zu', $3, '0.1')`, [
    phone,
    ['parents'],
    adult
  ]);
const due = () =>
  t.service<{ id: string; phone: string; language: string; token: string }>(
    `select id, phone, language, token from public.newsletter_whatsapp_due()`
  );

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
});
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('newsletter_subscriptions', $1)`, [
    'Opt-in wording 0.1 signed off on 2026-12-09'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('newsletter_subscriptions', true)`);
};

describe('newsletter on WhatsApp (NL-a2b)', () => {
  it('is shut while the legal switch is off', async () => {
    await expect(subscribe('082 123 4567')).rejects.toThrow(/not open/);
    expect(await due()).toEqual([]);
  });

  it('reads South African and international numbers, and refuses others', async () => {
    const [r] = await t.anon<Record<string, string | null>>(
      `select public.newsletter_phone('082 123 4567') a, public.newsletter_phone('+27 82-123-4567') b,
              public.newsletter_phone('0044 20 7946 0000') c, public.newsletter_phone('27821234567') d,
              public.newsletter_phone('12345') e, public.newsletter_phone('0821234567x') f`
    );
    expect(r).toEqual({
      a: '+27821234567',
      b: '+27821234567',
      c: '+442079460000',
      d: '+27821234567',
      e: null,
      f: null
    });
    await switchOn();
    await expect(subscribe('12345')).rejects.toThrow(/look right/);
    await expect(subscribe('0821234567', false)).rejects.toThrow(/18 or older/);
  });

  it('starts only on the button from the same number; STOP suppresses it', async () => {
    await switchOn();
    await subscribe('082 123 4567');
    await t.anon(`select public.newsletter_subscribe('a@example.org', $1, 'en', true, '0.1')`, [
      ['teachers']
    ]);
    // The email queue doesn't see the number, nor the WhatsApp queue the address.
    expect(
      (await t.service<{ email: string }>(`select email from public.newsletter_confirm_due()`)).map(
        (r) => r.email
      )
    ).toEqual(['a@example.org']);
    const [row] = await due();
    expect(row).toMatchObject({ phone: '+27821234567', language: 'zu' });
    await t.service(`select public.newsletter_confirm_mailed($1)`, [row?.id]);
    expect(await due()).toEqual([]);
    const confirm = (phone: string) =>
      t.service<{ language: string | null }>(
        `select public.newsletter_confirm_whatsapp($1, $2) as language`,
        [row?.token, phone]
      );
    expect(await confirm('+27829999999')).toEqual([{ language: null }]);
    expect(await confirm('+27821234567')).toEqual([{ language: 'zu' }]);
    const counts = await t.as<{ channel: string; status: string }>(
      ROOT,
      `select channel, status from public.newsletter_subscriber_counts() order by channel`
    );
    expect(counts).toEqual([
      { channel: 'email', status: 'pending' },
      { channel: 'whatsapp', status: 'active' }
    ]);
    expect(await t.service(`select public.newsletter_stop_whatsapp('+27821234567') as ok`)).toEqual(
      [{ ok: true }]
    );
    expect(
      await t.owner(`select 1 from public.newsletter_subscribers where channel = 'whatsapp'`)
    ).toEqual([]);
    const [hash] = await t.owner<{ h: string }>(
      `select email_hash as h from public.newsletter_suppressed`
    );
    expect(hash?.h).toMatch(/^[0-9a-f]{64}$/);
    expect(await t.service(`select public.newsletter_stop_whatsapp('+27821234567') as ok`)).toEqual(
      [{ ok: false }]
    );
  });

  it('the unsubscribe link suppresses a number too; services only for the queue', async () => {
    await switchOn();
    await subscribe('0821234567');
    const [sub] = await t.owner<{ token: string }>(
      `select unsubscribe_token as token from public.newsletter_subscribers`
    );
    expect(await t.anon(`select public.newsletter_unsubscribe($1) as ok`, [sub?.token])).toEqual([
      { ok: true }
    ]);
    expect(await t.owner(`select reason from public.newsletter_suppressed`)).toEqual([
      { reason: 'unsubscribed' }
    ]);
    await expect(t.anon(`select * from public.newsletter_whatsapp_due()`)).rejects.toThrow();
    await expect(
      t.anon(`select public.newsletter_confirm_whatsapp('x', '+27821234567')`)
    ).rejects.toThrow();
  });
});
