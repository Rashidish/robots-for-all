// Impact reporting IR-7b1 (migration 0344): the report builder reads the place counts one month
// at a time; groups under the minimum are merged into "other" so none can be worked out.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ANALYST = '00000000-0000-4000-8000-000000000002';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const MONTH = '2026-11-01';
let t: TestDb;

type Row = { cell: Record<string, unknown>; value: number | null; suppressed: boolean };
const cells = (splits: string[], filters: Record<string, string> = {}, user = ANALYST) =>
  t.as<Row>(
    user,
    `select cell, value::int as value, suppressed
       from public.place_cells($1::date, $2::text[], $3::jsonb)`,
    [MONTH, splits, JSON.stringify(filters)]
  );
const put = (
  user_type: string,
  country: string,
  region: string | null,
  city: string | null,
  n: number
) =>
  t.owner(
    `insert into public.place_counts (month, measure, user_type, country, region, city, value)
     values ($1, 'active_users_place', $2, $3, $4, $5, $6)`,
    [MONTH, user_type, country, region, city, n]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ANALYST]: 'analyst@example.org',
    [TEACHER]: 'teacher@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'reports')`, [ANALYST]);
  await put('learner', 'ZA', 'Gauteng', 'Johannesburg', 40);
  await put('adult', 'ZA', 'Gauteng', 'Johannesburg', 12);
  await put('learner', 'ZA', 'Gauteng', 'Pretoria', 15);
  await put('learner', 'ZA', 'Limpopo', 'Polokwane', 4);
  await put('learner', 'ZA', 'Limpopo', null, 3);
  await put('learner', 'ZA', 'Western Cape', 'Cape Town', 20);
  await put('learner', 'NA', 'Khomas', 'Windhoek', 2);
});

describe('place cells (IR-7b1)', () => {
  it('splits by country and region, merging small groups into other', async () => {
    expect(await cells(['country', 'region'])).toEqual([
      // Khomas (2) and Limpopo (7) are under 10 and make only 9, so the Western Cape joins them.
      { cell: { country: 'other', region: 'other' }, value: 29, suppressed: false },
      { cell: { country: 'ZA', region: 'Gauteng' }, value: 67, suppressed: false }
    ]);
  });

  it('merges one small group with the next smallest, so it cannot be subtracted', async () => {
    expect(await cells(['city'], { country: 'ZA', region: 'Gauteng' })).toEqual([
      { cell: { city: 'Pretoria' }, value: 15, suppressed: false },
      { cell: { city: 'Johannesburg' }, value: 52, suppressed: false }
    ]);
    await put('learner', 'ZA', 'Gauteng', 'Soweto', 5);
    expect(await cells(['city'], { country: 'ZA', region: 'Gauteng' })).toEqual([
      { cell: { city: 'other' }, value: 20, suppressed: false },
      { cell: { city: 'Johannesburg' }, value: 52, suppressed: false }
    ]);
  });

  it('hides a total under the minimum and shows a big one', async () => {
    expect(await cells([], { country: 'NA' })).toEqual([
      { cell: {}, value: null, suppressed: true }
    ]);
    expect(await cells([])).toEqual([{ cell: {}, value: 96, suppressed: false }]);
    expect(await cells(['user_type'], { country: 'ZA' })).toEqual([
      { cell: { user_type: 'adult' }, value: 12, suppressed: false },
      { cell: { user_type: 'learner' }, value: 82, suppressed: false }
    ]);
  });

  it('takes one whole month, known splits and filters, and logs every run', async () => {
    await expect(
      t.as(ANALYST, `select * from public.place_cells('2026-11-02', '{}', '{}')`)
    ).rejects.toThrow(/whole month/);
    await expect(cells(['suburb'])).rejects.toThrow(/not a split/);
    await expect(cells([], { organisation_id: 'x' })).rejects.toThrow(/not a filter/);
    await expect(cells(['country', 'region', 'city', 'user_type'])).rejects.toThrow(/three/);
    await cells(['country']);
    const runs = await t.owner<{ target: string }>(
      `select target from public.audit_log where action = 'reports.run'`
    );
    expect(runs.map((r) => r.target)).toEqual(['active_users_place']);
  });

  it('is for the reports role and owners only', async () => {
    await expect(cells(['country'], {}, TEACHER)).rejects.toThrow(/reports role/);
    await expect(
      t.anon(`select * from public.place_cells('2026-11-01', '{}', '{}')`)
    ).rejects.toThrow();
  });
});
