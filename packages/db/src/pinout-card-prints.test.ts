// The pinout card in paper use (migration 0272; board-care spec MB-6): an
// anonymous print of kind pinout_card, its one sheet counted in paper_sheets.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({});
});

describe('pinout card in paper use', () => {
  it('counts a printed pinout card anonymously', async () => {
    const day = new Date().toISOString().slice(0, 10);
    await t.anon(`select public.count_prints($1::jsonb, 'adult')`, [
      JSON.stringify([
        {
          item: 'microbit-board',
          kind: 'pinout_card',
          language: 'en',
          grades: [],
          day,
          sheets: 1
        }
      ])
    ]);
    const [row] = await t.owner<{ value: number }>(
      `select value::int as value from public.stats_daily
        where measure = 'paper_sheets' and kind = 'pinout_card' and item = 'microbit-board'`
    );
    expect(row?.value).toBe(1);
  });
});
