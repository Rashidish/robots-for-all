import { describe, expect, it } from 'vitest';
import { pickSeason } from './season-now';

const s1 = { id: 'one', from: '2027-01-13', to: '2027-12-08' };
const s2 = { id: 'two', from: '2028-01-12', to: '2028-12-06' };

describe('This season', () => {
  it('shows the next season before any has started', () => {
    expect(pickSeason([s2, s1], new Date(2026, 11, 7))).toEqual({
      season: s1,
      state: 'upcoming',
      isNew: false
    });
  });
  it('shows the running season, new for its first 30 days', () => {
    expect(pickSeason([s1, s2], new Date(2027, 0, 13))).toEqual({
      season: s1,
      state: 'current',
      isNew: true
    });
    expect(pickSeason([s1, s2], new Date(2027, 2, 1))?.isNew).toBe(false);
    expect(pickSeason([s1, s2], new Date(2027, 11, 8))?.season).toBe(s1);
  });
  it('shows none once every season is over', () => {
    expect(pickSeason([s1], new Date(2028, 0, 1))).toBeNull();
    expect(pickSeason([], new Date(2027, 0, 1))).toBeNull();
  });
});
