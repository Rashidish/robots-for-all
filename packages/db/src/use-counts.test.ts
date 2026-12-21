// Impact reporting IR-8a (migration 0345): devices, lesson and tool use and learning actions,
// counted from signed-out phones behind the use_counts legal switch and site sub-switch; the
// request's area is added to the count and dropped. Nothing in use_counts is about a person.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;

const AREA = { country: 'ZA', region: 'Gauteng', city: 'Johannesburg' };
const today = () => new Date().toISOString().slice(0, 10);
const count = (events: unknown, signedIn = false, area: unknown = AREA) =>
  t.anon<{ n: number }>(
    `select q.n from (select set_config('request.headers', $1, true)) h,
       lateral (select public.count_use($2::jsonb, $3) as n) q`,
    [
      JSON.stringify(area === null ? {} : { 'x-rfa-area': JSON.stringify(area) }),
      JSON.stringify(events),
      signedIn
    ]
  );
const rows = () =>
  t.owner<Record<string, unknown>>(
    `select to_char(day, 'YYYY-MM-DD') as day, measure, item, signed_in, country, region, city,
            value::int as value
       from public.use_counts order by measure, item nulls first, signed_in`
  );
const switchesOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('use_counts', $1)`, [
    'Devices and use signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('use_counts', true)`);
  await t.as(
    ROOT,
    `select public.set_module_sub('lessons.use_counts', 'platform', null, null, null, null, true, $1)`,
    ['Switched on after the sign-off']
  );
};

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
});

describe('device and use counts (IR-8a)', () => {
  it('counts nothing while either switch is off', async () => {
    expect((await count([{ measure: 'devices_visited' }]))[0]?.n).toBe(0);
    await t.as(ROOT, `select public.record_legal_signoff('use_counts', $1)`, ['Signed off now']);
    await t.as(ROOT, `select public.set_legal_switch('use_counts', true)`);
    // The site sub-switch starts off too.
    expect((await count([{ measure: 'devices_visited' }]))[0]?.n).toBe(0);
    expect(await rows()).toEqual([]);
  });

  it('adds up devices by month and use by day, with the area', async () => {
    await switchesOn();
    const month = `${today().slice(0, 7)}-01`;
    await count([
      { measure: 'devices_visited', day: today() },
      { measure: 'devices_active' },
      { measure: 'lesson_opens', item: 'p1-crank-01' },
      { measure: 'tool_uses', item: 'code' },
      { measure: 'learning_actions', item: 'program_run' }
    ]);
    await count([{ measure: 'devices_visited' }, { measure: 'tool_uses', item: 'code' }], true);
    await count([{ measure: 'devices_visited' }]);
    const area = { country: 'ZA', region: 'Gauteng', city: 'Johannesburg' };
    expect(await rows()).toEqual([
      { day: month, measure: 'devices_active', item: null, signed_in: false, ...area, value: 1 },
      { day: month, measure: 'devices_visited', item: null, signed_in: false, ...area, value: 2 },
      { day: month, measure: 'devices_visited', item: null, signed_in: true, ...area, value: 1 },
      {
        day: today(),
        measure: 'learning_actions',
        item: 'program_run',
        signed_in: false,
        ...area,
        value: 1
      },
      {
        day: today(),
        measure: 'lesson_opens',
        item: 'p1-crank-01',
        signed_in: false,
        ...area,
        value: 1
      },
      { day: today(), measure: 'tool_uses', item: 'code', signed_in: false, ...area, value: 1 },
      { day: today(), measure: 'tool_uses', item: 'code', signed_in: true, ...area, value: 1 }
    ]);
  });

  it('skips bad events and counts without an area', async () => {
    await switchesOn();
    const [r] = await count(
      [
        { measure: 'tool_uses', item: 'facebook' },
        { measure: 'tool_uses' },
        { measure: 'lesson_opens', item: 'Bad Id' },
        { measure: 'learning_actions', item: 'page_view' },
        { measure: 'people', item: 'x' },
        'nonsense',
        { measure: 'devices_visited', item: 'ignored', day: '1999-01-01' }
      ],
      false,
      null
    );
    expect(r?.n).toBe(1);
    expect(await rows()).toEqual([
      {
        day: `${today().slice(0, 7)}-01`,
        measure: 'devices_visited',
        item: null,
        signed_in: false,
        country: null,
        region: null,
        city: null,
        value: 1
      }
    ]);
    await expect(
      count(Array.from({ length: 21 }, () => ({ measure: 'devices_visited' })))
    ).rejects.toThrow(/at most 20/);
  });

  it('keeps nothing about a person, and nobody but the server reads the counts', async () => {
    await switchesOn();
    await count([{ measure: 'devices_visited' }]);
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'use_counts' order by column_name`
    );
    expect(cols.map((c) => c.column_name)).toEqual([
      'city',
      'country',
      'day',
      'id',
      'item',
      'measure',
      'region',
      'signed_in',
      'value'
    ]);
    await expect(t.anon(`select * from public.use_counts`)).rejects.toThrow();
    await expect(t.as(ROOT, `select * from public.use_counts`)).rejects.toThrow();
  });
});
