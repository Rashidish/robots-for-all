import { describe, expect, it } from 'vitest';
import { shown, STAT_GROUPS } from './stats';

describe('competition statistics', () => {
  it('shows hidden groups as fewer than the minimum, and nothing yet as a dash', () => {
    expect(shown(null, 10, 'fewer than')).toBe('fewer than 10');
    expect(shown(undefined, 10, 'fewer than')).toBe('–');
    expect(shown(12, 10, 'fewer than')).toBe('12');
  });

  it('lists every headline number once', () => {
    const keys = STAT_GROUPS.flatMap((g) => g.items.map((i) => `${g.key}.${i}`));
    expect(new Set(keys).size).toBe(keys.length);
    // Word keys can't hold digits.
    for (const g of STAT_GROUPS)
      for (const i of g.items) expect(`comp_stats_${i}`).toMatch(/^[a-z]+(_[a-z]+)+$/);
  });
});
