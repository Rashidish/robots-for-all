// Impact reporting IR-8d1 (migration 0347): the report builder reads the device, use and board
// counts one month and one measure at a time; groups under the minimum are merged into "other".
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ANALYST = '00000000-0000-4000-8000-000000000002';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const MONTH = '2026-11-01';
let t: TestDb;

type Row = { cell: Record<string, unknown>; value: number | null; suppressed: boolean };
const cells = (
  measure: string,
  splits: string[],
  filters: Record<string, string> = {},
  user = ANALYST
) =>
  t.as<Row>(
    user,
    `select cell, value::int as value, suppressed
       from public.use_cells($1, $2::date, $3::text[], $4::jsonb)`,
    [measure, MONTH, splits, JSON.stringify(filters)]
  );
const use = (day: string, measure: string, item: string | null, signedIn: boolean, n: number) =>
  t.owner(
    `insert into public.use_counts (day, measure, item, signed_in, country, region, value)
     values ($1, $2, $3, $4, 'ZA', 'Gauteng', $5)`,
    [day, measure, item, signedIn, n]
  );
const board = (measure: string, controller: string | null, profile: string | null, n: number) =>
  t.owner(
    `insert into public.board_counts (month, measure, controller, profile, confirmed, country, value)
     values ($1, $2, $3, $4, $5, 'ZA', $6)`,
    [MONTH, measure, controller, profile, profile === null ? null : false, n]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ANALYST]: 'analyst@example.org',
    [TEACHER]: 'teacher@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'reports')`, [ANALYST]);
  await use(MONTH, 'devices_visited', null, false, 30);
  await use(MONTH, 'devices_visited', null, true, 4);
  await use('2026-11-03', 'tool_uses', 'code', false, 12);
  await use('2026-11-20', 'tool_uses', 'code', true, 9);
  await use('2026-11-20', 'tool_uses', 'lab', false, 3);
  await use('2026-12-01', 'tool_uses', 'code', false, 50);
  await use('2026-11-04', 'learning_actions', 'board_flash', false, 11);
  await use('2026-11-04', 'learning_actions', 'program_run', false, 40);
  await board('board_flashes', 'microbit-v2', null, 14);
  await board('board_flashes', 'pico', null, 2);
  await board('expansion_boards', null, 'l9110s-basic', 12);
});

describe('use cells (IR-8d1)', () => {
  it('keeps devices apart, signed out and signed in, merging a small group', async () => {
    expect(await cells('devices_visited', [])).toEqual([
      { cell: {}, value: 34, suppressed: false }
    ]);
    expect(await cells('devices_visited', ['signed_in'])).toEqual([
      // Signed in (4) is under 10, so signed out joins it as "other".
      { cell: { signed_in: 'other' }, value: 34, suppressed: false }
    ]);
  });

  it('adds up a whole month of daily counts, not the next month', async () => {
    expect(await cells('tool_uses', ['item'])).toEqual([
      { cell: { item: 'other' }, value: 24, suppressed: false }
    ]);
    expect(await cells('tool_uses', [], { item: 'code' })).toEqual([
      { cell: {}, value: 21, suppressed: false }
    ]);
  });

  it('shows the hardware share and the boards by controller and driver', async () => {
    expect(await cells('hardware_share', ['source'])).toEqual([
      { cell: { source: 'board' }, value: 11, suppressed: false },
      { cell: { source: 'simulator' }, value: 40, suppressed: false }
    ]);
    expect(await cells('board_flashes', ['controller'])).toEqual([
      { cell: { controller: 'other' }, value: 16, suppressed: false }
    ]);
    expect(await cells('expansion_boards', ['profile', 'confirmed'])).toEqual([
      { cell: { profile: 'l9110s-basic', confirmed: false }, value: 12, suppressed: false }
    ]);
  });

  it('refuses unknown measures and splits, and anyone without the reports role', async () => {
    await expect(cells('people', [])).rejects.toThrow(/not a measure/);
    await expect(cells('board_flashes', ['item'])).rejects.toThrow(/not a split/);
    await expect(cells('devices_visited', [], { item: 'x' })).rejects.toThrow(/not a filter/);
    await expect(cells('tool_uses', [], {}, TEACHER)).rejects.toThrow();
    const audit = await t.owner<{ target: string }>(
      `select target from public.audit_log where action = 'reports.run' order by id`
    );
    expect(audit.length).toBe(0);
    await cells('tool_uses', []);
    expect(
      (
        await t.owner<{ target: string }>(
          `select target from public.audit_log where action = 'reports.run' order by id`
        )
      ).map((a) => a.target)
    ).toEqual(['use_tool_uses']);
  });
});
