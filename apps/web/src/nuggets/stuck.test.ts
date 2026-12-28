import { describe, expect, it } from 'vitest';
import { readClassNuggets, stuckItems, type ClassNugget, type StuckRow } from './stuck';

const nuggets: ClassNugget[] = [
  { id: 'drive-to-gate', title: 'Drive to the gate', goals: ['It works', 'Short', 'Every map'] },
  { id: 'spot-the-fake', title: 'Spot the fake', goals: ['All right', 'First go', 'Mixed up'] }
];
const row = (over: Partial<StuckRow>): StuckRow => ({
  nugget_id: 'drive-to-gate',
  fewer_than_10: false,
  tried: 12,
  finished: 8,
  median_tries: '3.5',
  stuck_at: 2,
  ...over
});

describe('Where my class is stuck (NG-d2)', () => {
  it('names the goal most often not reached, in the Nugget’s own words', () => {
    expect(stuckItems(nuggets, [row({})])).toEqual([
      {
        id: 'drive-to-gate',
        title: 'Drive to the gate',
        small: false,
        tried: 12,
        finished: 8,
        median: '3.5',
        stuckAt: 'Short'
      }
    ]);
    expect(
      stuckItems(nuggets, [row({ nugget_id: 'spot-the-fake', stuck_at: 3 })])[0]
    ).toMatchObject({ stuckAt: 'Mixed up' });
  });

  it('shows only "fewer than 10" for a small group, and nothing stuck when all is reached', () => {
    const items = stuckItems(nuggets, [
      row({ nugget_id: 'spot-the-fake', fewer_than_10: true, tried: null, finished: null }),
      row({ stuck_at: null, median_tries: 2 })
    ]);
    expect(items).toEqual([
      expect.objectContaining({ id: 'drive-to-gate', stuckAt: null, median: '2' }),
      { id: 'spot-the-fake', title: 'Spot the fake', small: true }
    ]);
  });

  it('leaves out Nuggets no longer on the site, and odd list entries', () => {
    expect(stuckItems(nuggets, [row({ nugget_id: 'gone-now' })])).toEqual([]);
    expect(
      readClassNuggets({ nuggets: [...nuggets, { id: 'x', title: 'X', goals: ['a'] }, null] })
    ).toEqual(nuggets);
    expect(readClassNuggets(null)).toEqual([]);
  });
});
