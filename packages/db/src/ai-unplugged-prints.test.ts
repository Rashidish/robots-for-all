// The AI Unplugged cards in paper use (migration 0279; ai-lab spec AI-22): an
// anonymous print of kind ai_unplugged, its two sheets counted in paper_sheets.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({});
});

describe('AI Unplugged cards in paper use', () => {
  it('counts a printed AI Unplugged activity anonymously', async () => {
    const day = new Date().toISOString().slice(0, 10);
    await t.anon(`select public.count_prints($1::jsonb, 'adult')`, [
      JSON.stringify([
        {
          item: 'ai-is-it-ai',
          kind: 'ai_unplugged',
          language: 'en',
          grades: [],
          day,
          sheets: 2
        }
      ])
    ]);
    const [row] = await t.owner<{ value: number }>(
      `select value::int as value from public.stats_daily
        where measure = 'paper_sheets' and kind = 'ai_unplugged' and item = 'ai-is-it-ai'`
    );
    expect(row?.value).toBe(2);
  });
});
