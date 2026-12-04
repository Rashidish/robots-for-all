import { describe, expect, it } from 'vitest';
import { STAT_LABELS, statValue } from './competition-stats';

describe('competition statistics labels', () => {
  it('shows hidden groups as fewer than the minimum', () => {
    expect(statValue(null, 10)).toBe('fewer than 10');
    expect(statValue(undefined, 10)).toBe('–');
    expect(statValue(0, 10)).toBe('0');
  });
  it('labels every group the database returns', () => {
    expect(Object.keys(STAT_LABELS)).toEqual([
      'participation',
      'activity',
      'judging',
      'views',
      'outcomes'
    ]);
  });
});
