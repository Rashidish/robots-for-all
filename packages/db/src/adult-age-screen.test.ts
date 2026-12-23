// Access and profile AP-b1 (migration 0393): the neutral age screen. Only the year and month are
// kept, an under-18 date pauses the account, the answer is given once, and nothing changes while
// the adult_age_screen legal switch is off.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADULT = '00000000-0000-4000-8000-000000000011';
const YOUNG = '00000000-0000-4000-8000-000000000012';
let t: TestDb;

const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('adult_age_screen', $1)`, [
    'Age screen signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('adult_age_screen', true)`);
};
const state = async (u: string) =>
  (await t.as<{ s: Record<string, boolean> }>(u, `select public.adult_age_state() as s`))[0]?.s;
const answer = async (u: string, birth: string) =>
  (await t.as<{ r: string }>(u, `select public.answer_adult_age($1::date) as r`, [birth]))[0]?.r;
/**
 * An adult action (it calls require_adult first): the error it gives. A working account gets past
 * require_adult to the action's own refusal (not this organisation's admin).
 */
const act = (u: string) =>
  t.as(u, `select public.set_partner_register(gen_random_uuid(), false, null)`);
const WORKS = /organisation's admin/;
/** A birth date this many years ago today, shifted by days (negative: later). */
const yearsAgo = (years: number, days = 0) => {
  const d = new Date(Date.now() + 2 * 3600_000); // South Africa's date
  d.setUTCFullYear(d.getUTCFullYear() - years);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADULT]: 'adult@example.org',
    [YOUNG]: 'young@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADULT, YOUNG]) await t.as(u, `select public.touch_adult()`);
});

describe('adult age screen', () => {
  it('asks nothing and keeps nothing while the switch is off', async () => {
    expect(await state(ADULT)).toEqual({ open: false, answered: false, paused: false });
    await expect(answer(ADULT, '1990-05-17')).rejects.toThrow(/not open/);
    // Adult actions work as before.
    await expect(act(ADULT)).rejects.toThrow(WORKS);
  });

  it('keeps only the year and month of an adult, once', async () => {
    await switchOn();
    expect(await state(ADULT)).toEqual({ open: true, answered: false, paused: false });
    // Until the adult answers, adult actions are refused; signing in still works.
    await expect(act(ADULT)).rejects.toThrow(/age question/);
    await t.as(ADULT, `select public.touch_adult('Thandi')`);
    expect(await answer(ADULT, '1990-05-17')).toBe('adult');
    const rows = await t.owner<{ birth_month: string }>(
      `select birth_month::text from public.adult_birth_months where user_id = $1`,
      [ADULT]
    );
    expect(rows).toEqual([{ birth_month: '1990-05-01' }]);
    expect(await state(ADULT)).toEqual({ open: true, answered: true, paused: false });
    await expect(act(ADULT)).rejects.toThrow(WORKS);
    // No quick retry, and nobody reads the table directly.
    await expect(answer(ADULT, '1980-01-01')).rejects.toThrow(/already answered/);
    await expect(t.as(ADULT, `select * from public.adult_birth_months`)).rejects.toThrow();
  });

  it('pauses an account whose date is under 18 and keeps no date', async () => {
    await switchOn();
    expect(await answer(YOUNG, yearsAgo(18, -1))).toBe('under_18');
    expect(await state(YOUNG)).toEqual({ open: true, answered: false, paused: true });
    await expect(act(YOUNG)).rejects.toThrow(/paused/);
    await expect(answer(YOUNG, '1990-01-01')).rejects.toThrow(/already answered/);
    const kept = await t.owner(`select 1 from public.adult_birth_months where user_id = $1`, [
      YOUNG
    ]);
    expect(kept).toEqual([]);
    // The pause stays when the switch goes off again.
    await t.as(ROOT, `select public.set_legal_switch('adult_age_screen', false)`);
    await expect(act(YOUNG)).rejects.toThrow(/paused/);
  });

  it('counts an 18th birthday today as 18', async () => {
    await switchOn();
    expect(await answer(ADULT, yearsAgo(18))).toBe('adult');
  });

  it('refuses dates in the future or long ago', async () => {
    await switchOn();
    await expect(answer(ADULT, yearsAgo(0, -3))).rejects.toThrow(/real birth date/);
    await expect(answer(ADULT, '1890-01-01')).rejects.toThrow(/real birth date/);
  });

  it('is refused for anyone not signed in as an adult', async () => {
    await switchOn();
    await expect(t.anon(`select public.answer_adult_age('1990-01-01')`)).rejects.toThrow();
  });
});
