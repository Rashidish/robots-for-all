// A tool's printed guide cheat sheet in paper use (migration 0268; guides spec GD-9): an anonymous
// print of kind guide_sheet, its one A4 sheet counted in paper_sheets, the item naming the tool.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({});
});

describe('guide cheat sheets in paper use', () => {
  it('counts a printed cheat sheet anonymously, by tool', async () => {
    const day = new Date().toISOString().slice(0, 10);
    await t.anon(`select public.count_prints($1::jsonb, 'adult')`, [
      JSON.stringify([
        { item: 'lab', kind: 'guide_sheet', language: 'en', grades: [], day, sheets: 1 }
      ])
    ]);
    const [row] = await t.owner<{ value: number }>(
      `select value::int as value from public.stats_daily
        where measure = 'paper_sheets' and kind = 'guide_sheet' and item = 'lab'`
    );
    expect(row?.value).toBe(1);
  });
});
