// The Build booklet in paper use (migration 0328; the-build spec TB-13): a
// printed issue is an anonymous print of kind newsletter, its two A4 sheets counted.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({});
});

describe('The Build booklet in paper use', () => {
  it('counts a printed booklet anonymously', async () => {
    const day = new Date().toISOString().slice(0, 10);
    await t.anon(`select public.count_prints($1::jsonb, 'adult')`, [
      JSON.stringify([
        {
          item: 'the-build-2027-02-learners',
          kind: 'newsletter',
          language: 'en',
          grades: [],
          day,
          sheets: 2
        }
      ])
    ]);
    const [row] = await t.owner<{ value: number }>(
      `select value::int as value from public.stats_daily
        where measure = 'paper_sheets' and kind = 'newsletter' and item = 'the-build-2027-02-learners'`
    );
    expect(row?.value).toBe(2);
  });
});
