// Impact reporting IR-8c (migration 0346): boards by type and distinct boards per month. The
// phone scrambles a board's ID with the month's code; the server keeps scrambled values only
// until the month closes, then keeps the number and deletes the values and the code.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;

const AREA = { country: 'ZA', region: 'Gauteng', city: 'Johannesburg' };
const thisMonth = () => `${new Date().toISOString().slice(0, 7)}-01`;
const withArea = (sql: string) =>
  `select q.n from (select set_config('request.headers', $1, true)) h, lateral (${sql}) q`;
const headers = JSON.stringify({ 'x-rfa-area': JSON.stringify(AREA) });
const count = (events: unknown) =>
  t.anon<{ n: number }>(withArea(`select public.count_boards($2::jsonb) as n`), [
    headers,
    JSON.stringify(events)
  ]);
const code = async () =>
  (await t.anon<{ c: string | null }>(`select public.board_month_code() as c`))[0]?.c ?? null;
const rows = () =>
  t.owner<Record<string, unknown>>(
    `select to_char(month, 'YYYY-MM-DD') as month, measure, controller, profile, confirmed,
            value::int as value
       from public.board_counts order by month, measure, controller nulls first, profile, confirmed`
  );
const S1 = 'a'.repeat(32);
const S2 = 'b'.repeat(32);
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

describe('board counts (IR-8c)', () => {
  it('gives no code and counts nothing while the switches are off', async () => {
    expect(await code()).toBeNull();
    expect((await count([{ kind: 'flash', controller: 'pico' }]))[0]?.n).toBe(0);
    expect(await rows()).toEqual([]);
  });

  it('gives the same code all month', async () => {
    await switchesOn();
    const c = await code();
    expect(c).toMatch(/^[0-9a-f]{32}$/);
    expect(await code()).toBe(c);
  });

  it('counts flashes and connections by controller, and the driver on a micro:bit', async () => {
    await switchesOn();
    const [r] = await count([
      { kind: 'flash', controller: 'microbit-v2', profile: 'l9110s-basic', scrambled: S1 },
      { kind: 'flash', controller: 'microbit-v2', profile: 'l9110s-basic', scrambled: S1 },
      { kind: 'connect', controller: 'microbit-v2', scrambled: S2 },
      // A Pico takes no robot profile.
      { kind: 'flash', controller: 'pico', profile: 'l9110s-basic' },
      { kind: 'flash', controller: 'arduino' },
      { kind: 'jump', controller: 'pico' },
      { kind: 'connect', controller: 'esp32', scrambled: 'not-hex' }
    ]);
    expect(r?.n).toBe(5);
    const m = thisMonth();
    expect(await rows()).toEqual([
      {
        month: m,
        measure: 'board_connects',
        controller: 'esp32',
        profile: null,
        confirmed: null,
        value: 1
      },
      {
        month: m,
        measure: 'board_connects',
        controller: 'microbit-v2',
        profile: null,
        confirmed: null,
        value: 1
      },
      {
        month: m,
        measure: 'board_flashes',
        controller: 'microbit-v2',
        profile: null,
        confirmed: null,
        value: 2
      },
      {
        month: m,
        measure: 'board_flashes',
        controller: 'pico',
        profile: null,
        confirmed: null,
        value: 1
      },
      {
        month: m,
        measure: 'expansion_flashes',
        controller: null,
        profile: 'l9110s-basic',
        confirmed: false,
        value: 2
      }
    ]);
    // This month's values wait in board_seen; nothing distinct is counted until the month closes.
    const seen = await t.owner<{ n: number }>(`select count(*)::int as n from public.board_seen`);
    expect(seen[0]?.n).toBe(3);
  });

  it('takes a profile on a connection only when its chip was found (IR-8c2)', async () => {
    await switchesOn();
    const [r] = await count([
      // The chip check found the board: the pair waits in board_seen as confirmed.
      {
        kind: 'connect',
        controller: 'microbit-v2',
        profile: 'pca-board',
        confirmed: true,
        scrambled: S1
      },
      // No chip found: the profile is dropped, as before.
      { kind: 'connect', controller: 'microbit-v2', profile: 'pca-board', scrambled: S2 },
      // Only a micro:bit takes a robot profile.
      { kind: 'connect', controller: 'pico', profile: 'pca-board', confirmed: true }
    ]);
    expect(r?.n).toBe(3);
    // The chip check is neither an expansion flash nor a second connection.
    const measures = (await rows()).map(
      (x) => `${String(x['measure'])}:${String(x['controller'])}`
    );
    expect(measures).toEqual(['board_connects:microbit-v2', 'board_connects:pico']);
    const pairs = await t.owner<{ profile: string | null; confirmed: boolean; scrambled: string }>(
      `select profile, confirmed, scrambled from public.board_seen
        order by scrambled, profile nulls first`
    );
    expect(pairs).toEqual([
      { profile: null, confirmed: false, scrambled: S1 },
      { profile: 'pca-board', confirmed: true, scrambled: S1 },
      { profile: null, confirmed: false, scrambled: S2 }
    ]);
  });

  it('closes an old month: keeps the numbers, deletes the values and the code', async () => {
    await switchesOn();
    const last = `(date_trunc('month', current_date) - interval '1 month')::date`;
    await t.owner(`insert into public.board_month_codes (month, code) values (${last}, $1)`, [
      'c'.repeat(32)
    ]);
    await t.owner(
      `insert into public.board_seen (month, controller, profile, confirmed, scrambled, country)
       values (${last}, 'microbit-v2', null, false, $1, 'ZA'),
              (${last}, 'microbit-v2', null, false, $2, 'ZA'),
              (${last}, 'pico', null, false, $1, 'ZA'),
              (${last}, null, 'l9110s-basic', false, $1, 'ZA'),
              (${last}, null, 'l9110s-basic', true, $2, 'ZA')`,
      [S1, S2]
    );
    await code();
    const old = await t.owner<Record<string, unknown>>(
      `select measure, controller, profile, confirmed, value::int as value from public.board_counts
        order by measure, controller nulls first, confirmed`
    );
    expect(old).toEqual([
      {
        measure: 'boards_in_use',
        controller: 'microbit-v2',
        profile: null,
        confirmed: null,
        value: 2
      },
      { measure: 'boards_in_use', controller: 'pico', profile: null, confirmed: null, value: 1 },
      {
        measure: 'expansion_boards',
        controller: null,
        profile: 'l9110s-basic',
        confirmed: false,
        value: 1
      },
      {
        measure: 'expansion_boards',
        controller: null,
        profile: 'l9110s-basic',
        confirmed: true,
        value: 1
      }
    ]);
    const left = await t.owner<{ seen: number; codes: number }>(
      `select (select count(*)::int from public.board_seen) as seen,
              (select count(*)::int from public.board_month_codes where month < current_date
                 and month < date_trunc('month', current_date)) as codes`
    );
    expect(left[0]).toEqual({ seen: 0, codes: 0 });
  });

  it('keeps nothing about a person, and nobody but the server reads the tables', async () => {
    await switchesOn();
    await count([{ kind: 'connect', controller: 'pico', scrambled: S1 }]);
    for (const table of ['board_counts', 'board_seen', 'board_month_codes']) {
      await expect(t.anon(`select * from public.${table}`)).rejects.toThrow();
      await expect(t.as(ROOT, `select * from public.${table}`)).rejects.toThrow();
    }
    await expect(t.anon(`select public.close_board_months()`)).rejects.toThrow();
  });
});
