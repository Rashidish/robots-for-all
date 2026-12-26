// Modules MOD-g4an and MOD-g4ao (migration 0483): the newsletter by email and on WhatsApp are
// sub-switches of the newsletter module, read for the platform. Off, no new subscriber on that
// channel and newsletter_channel_on tells the notify service to send nothing on it; subscribers
// already in stay and can still leave.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;

const byEmail = (email: string) =>
  t.anon(`select public.newsletter_subscribe($1, '{parents}', 'en', true, '0.1')`, [email]);
const byWhatsApp = (phone: string) =>
  t.anon(`select public.newsletter_subscribe_whatsapp($1, '{parents}', 'en', true, '0.1')`, [
    phone
  ]);
const channelOn = async (channel: string) =>
  (await t.service<{ on: boolean }>(`select public.newsletter_channel_on($1) as on`, [channel]))[0]
    ?.on;
const switchOff = (sub: string) =>
  t.owner(
    `insert into public.module_sub_values (sub, level, is_on, reason)
     values ($1, 'platform', false, 'Paused for testing')`,
    [sub]
  );
const count = async () =>
  (await t.owner<{ n: number }>(`select count(*)::int as n from public.newsletter_subscribers`))[0]
    ?.n;

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.record_legal_signoff('newsletter_subscriptions', $1)`, [
    'Opt-in wording 0.1 signed off on 2026-12-09'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('newsletter_subscriptions', true)`);
});

describe('the newsletter channels as sub-switches (MOD-g4an, MOD-g4ao)', () => {
  it('both are on at first', async () => {
    expect(await channelOn('email')).toBe(true);
    expect(await channelOn('whatsapp')).toBe(true);
    expect(await channelOn('sms')).toBe(false);
  });

  it('email off: no new email subscriber, WhatsApp carries on, those already in stay', async () => {
    await byEmail('first@example.org');
    await switchOff('newsletter.email');
    expect(await channelOn('email')).toBe(false);
    expect(await channelOn('whatsapp')).toBe(true);
    await expect(byEmail('second@example.org')).rejects.toThrow(/switched off/);
    await byWhatsApp('082 123 4567');
    expect(await count()).toBe(2);
    await t.owner(`delete from public.module_sub_values where sub = 'newsletter.email'`);
    await byEmail('second@example.org');
    expect(await count()).toBe(3);
  });

  it('WhatsApp off: no new WhatsApp subscriber, email carries on', async () => {
    await switchOff('newsletter.whatsapp');
    expect(await channelOn('whatsapp')).toBe(false);
    await expect(byWhatsApp('082 123 4567')).rejects.toThrow(/switched off/);
    await byEmail('first@example.org');
    expect(await count()).toBe(1);
  });

  it('the newsletter module off turns both off', async () => {
    await t.owner(
      `update public.module_switches set is_on = false, reason = 'Paused for testing'
        where module = 'newsletter'`
    );
    expect(await channelOn('email')).toBe(false);
    expect(await channelOn('whatsapp')).toBe(false);
  });

  it('only the notify service asks', async () => {
    await expect(t.anon(`select public.newsletter_channel_on('email')`)).rejects.toThrow(
      /permission/
    );
  });
});
