// Impact reporting IR-7a (migration 0343): active users counted by the request's area, once a
// month, behind the place_counts legal switch; nothing about the area is kept against the person.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADULT = '00000000-0000-4000-8000-000000000002';
const OTHER = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const AREA = { country: 'ZA', region: 'Gauteng', city: 'Johannesburg' };
/** touch_adult with the header the /db/ proxy sets. */
const touch = (user: string, area: unknown) =>
  t.as(
    user,
    `select q.* from (select set_config('request.headers', $1, true)) h,
       lateral (select public.touch_adult()) q`,
    [JSON.stringify(area === undefined ? {} : { 'x-rfa-area': JSON.stringify(area) })]
  );
const counts = () =>
  t.owner<{
    month: string;
    user_type: string;
    country: string;
    region: string;
    city: string;
    value: string;
  }>(
    `select to_char(month, 'YYYY-MM-DD') as month, user_type, country, region, city, value::text
       from public.place_counts order by user_type, country, city`
  );
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('place_counts', $1)`, [
    'Place counts signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('place_counts', true)`);
};
const learner = async () =>
  (
    await t.owner<{ id: string }>(
      `insert into public.learners (nickname, avatar, grade) values ('Ant-kid', 'robot', 5) returning id`
    )
  )[0]?.id ?? '';

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADULT]: 'adult@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
});

describe('active users by place (IR-7a)', () => {
  it('counts nothing and sets no flag while the legal switch is off', async () => {
    await touch(ADULT, AREA);
    expect(await counts()).toEqual([]);
    const [a] = await t.owner<{ m: string | null }>(
      `select place_counted_month::text as m from public.adults where user_id = $1`,
      [ADULT]
    );
    expect(a?.m).toBeNull();
  });

  it('counts an adult once a month, by the first area seen', async () => {
    await switchOn();
    await touch(ADULT, AREA);
    await touch(ADULT, { country: 'ZA', region: 'Western Cape', city: 'Cape Town' });
    await touch(OTHER, AREA);
    const month = new Date().toISOString().slice(0, 7) + '-01';
    expect(await counts()).toEqual([
      {
        month,
        user_type: 'adult',
        country: 'ZA',
        region: 'Gauteng',
        city: 'Johannesburg',
        value: '2'
      }
    ]);
  });

  it('keeps only the month against the person, never the area', async () => {
    await switchOn();
    await touch(ADULT, AREA);
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name in ('adults', 'learners')
          and column_name ~ '(country|region|city|place|ip_)'`
    );
    expect(cols.map((c) => c.column_name)).toEqual(['place_counted_month', 'place_counted_month']);
    const [a] = await t.owner<{ m: string }>(
      `select place_counted_month::text as m from public.adults where user_id = $1`,
      [ADULT]
    );
    expect(a?.m).toBe(new Date().toISOString().slice(0, 7) + '-01');
    const rows = await t.owner<Record<string, unknown>>(`select * from public.place_counts`);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(
        [
          'city',
          'country',
          'id',
          'measure',
          'month',
          // A foundation's id on its own centres' counts (IR-7b2b2b1), never a person's.
          'organisation_id',
          'region',
          'suburb',
          'user_type',
          'value'
        ].sort()
      );
    }
  });

  it('ignores a missing, bad or unknown area, and counts the person later', async () => {
    await switchOn();
    await touch(ADULT, undefined);
    await touch(ADULT, { country: 'South Africa' });
    await touch(ADULT, { country: 'XX' });
    await touch(ADULT, 'not an object');
    expect(await counts()).toEqual([]);
    await touch(ADULT, { country: 'za', region: '  ', city: 'Durban\u0007' });
    expect(await counts()).toMatchObject([
      { user_type: 'adult', country: 'ZA', region: null, city: null, value: '1' }
    ]);
  });

  it('counts a learner through the sign-in service only', async () => {
    await switchOn();
    const id = await learner();
    await expect(
      t.as(ADULT, `select public.count_learner_place($1, $2::jsonb)`, [id, JSON.stringify(AREA)])
    ).rejects.toThrow();
    const [first] = await t.service<{ ok: boolean }>(
      `select public.count_learner_place($1, $2::jsonb) as ok`,
      [id, JSON.stringify(AREA)]
    );
    const [again] = await t.service<{ ok: boolean }>(
      `select public.count_learner_place($1, $2::jsonb) as ok`,
      [id, JSON.stringify(AREA)]
    );
    expect([first?.ok, again?.ok]).toEqual([true, false]);
    expect(await counts()).toMatchObject([
      { user_type: 'learner', city: 'Johannesburg', value: '1' }
    ]);
  });

  it('keeps the counts away from app roles', async () => {
    await switchOn();
    await touch(ADULT, AREA);
    await expect(t.as(ADULT, `select * from public.place_counts`)).rejects.toThrow();
    await expect(t.anon(`select * from public.place_counts`)).rejects.toThrow();
  });
});
