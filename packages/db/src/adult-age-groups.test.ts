// Access and profile AP-b3 (migration 0395): adult age groups in impact reports come from the year
// and month the age screen keeps. The band is set when the adult answers, kept against the
// adult's own choice, refreshed before the nightly stats, and never shows the year or month.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADULT = '00000000-0000-4000-8000-000000000011';
const OTHER = '00000000-0000-4000-8000-000000000012';
let t: TestDb;

const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('adult_age_screen', $1)`, [
    'Age screen signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('adult_age_screen', true)`);
};
/** A birth date this many years ago today, shifted by days (negative: later). */
const yearsAgo = (years: number, days = 0) => {
  const d = new Date(Date.now() + 2 * 3600_000); // South Africa's date
  d.setUTCFullYear(d.getUTCFullYear() - years);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
};
const band = async (u: string) =>
  (
    await t.owner<{ age_band: string | null }>(
      `select age_band from public.adults where user_id = $1`,
      [u]
    )
  )[0]?.age_band;
const bandFor = async (month: string, on: string) =>
  (
    await t.owner<{ b: string | null }>(
      `select public.adult_band_from_month($1::date, $2::date) as b`,
      [month, on]
    )
  )[0]?.b;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADULT]: 'adult@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADULT, OTHER]) await t.as(u, `select public.touch_adult()`);
});

describe('adult age groups', () => {
  it('works out the band from the first of the birth month', async () => {
    expect(await bandFor('2000-06-01', '2018-05-31')).toBeNull();
    expect(await bandFor('2000-06-01', '2018-06-01')).toBe('18-24');
    expect(await bandFor('2000-06-01', '2025-05-31')).toBe('18-24');
    expect(await bandFor('2000-06-01', '2025-06-01')).toBe('25-34');
    expect(await bandFor('1980-01-01', '2026-12-23')).toBe('35-49');
    expect(await bandFor('1970-01-01', '2026-12-23')).toBe('50+');
  });

  it('sets the band when the adult answers, and keeps it against their own choice', async () => {
    await switchOn();
    await t.as(ADULT, `select public.answer_adult_age($1::date)`, [yearsAgo(30)]);
    expect(await band(ADULT)).toBe('25-34');
    // The adult's own band choice no longer changes it; gender and province still save.
    await t.as(ADULT, `select public.set_my_who('female', '50+', 'Gauteng')`);
    expect(await band(ADULT)).toBe('25-34');
    const [me] = await t.as<{ gender: string; age_band: string; province: string }>(
      ADULT,
      `select * from public.my_who()`
    );
    expect(me).toEqual({ gender: 'female', age_band: '25-34', province: 'Gauteng' });
  });

  it('leaves an adult who did not answer with the band they chose', async () => {
    await t.as(OTHER, `select public.set_my_who('male', '35-49', null)`);
    await t.service(`select public.refresh_adult_age_bands()`);
    expect(await band(OTHER)).toBe('35-49');
  });

  it('brings bands up to date before the nightly stats, as people get older', async () => {
    await switchOn();
    await t.as(ADULT, `select public.answer_adult_age($1::date)`, [yearsAgo(40)]);
    // A year and month 25 years ago this month: the stats run moves the adult to 25-34.
    const month = yearsAgo(25).slice(0, 8) + '01';
    await t.owner(
      `update public.adult_birth_months set birth_month = $2::date where user_id = $1`,
      [ADULT, month]
    );
    await t.owner(`update public.adults set age_band = '18-24' where user_id = $1`, [ADULT]);
    await t.service(`select public.build_stats()`);
    expect(await band(ADULT)).toBe('25-34');
    // Nothing to change: the refresh reports none.
    const [r] = await t.service<{ n: number }>(`select public.refresh_adult_age_bands() as n`);
    expect(r?.n).toBe(0);
  });

  it('keeps the year and month and the refresh closed to app roles', async () => {
    await expect(t.as(ADULT, `select public.refresh_adult_age_bands()`)).rejects.toThrow();
    await expect(t.as(ADULT, `select * from public.adult_birth_months`)).rejects.toThrow();
    await expect(
      t.as(ADULT, `select public.adult_band_from_month('2000-01-01', '2026-01-01')`)
    ).rejects.toThrow();
  });
});
