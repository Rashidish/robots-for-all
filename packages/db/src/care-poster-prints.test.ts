// The Board care poster and checklist in paper use (migration 0271; board-care spec BC-4): an
// anonymous print of kind care_poster, its two sheets counted in paper_sheets.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({});
});

describe('Board care poster in paper use', () => {
  it('counts a printed poster and checklist anonymously', async () => {
    const day = new Date().toISOString().slice(0, 10);
    await t.anon(`select public.count_prints($1::jsonb, 'adult')`, [
      JSON.stringify([
        {
          item: 'look-after-your-board',
          kind: 'care_poster',
          language: 'en',
          grades: [],
          day,
          sheets: 2
        }
      ])
    ]);
    const [row] = await t.owner<{ value: number }>(
      `select value::int as value from public.stats_daily
        where measure = 'paper_sheets' and kind = 'care_poster' and item = 'look-after-your-board'`
    );
    expect(row?.value).toBe(2);
  });
});
