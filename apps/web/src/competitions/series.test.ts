import { describe, expect, it } from 'vitest';
import { goesThrough } from '../../../../packages/events/src/blocks';
import { byCategory, cleanCode, codePayload, ruleText } from './series';

const t = (key: string) =>
  ({
    comp_series_rule_band: '{band} or better',
    comp_series_rule_top: 'Top {n} in each category',
    comp_exh_band_silver: 'Silver'
  })[key] ?? key;

describe('levels that feed the next one (EV-SF-d1)', () => {
  it('checks a round code’s rule before asking the database', () => {
    expect(codePayload('band', 'silver', '')).toEqual({
      p_rule: 'band',
      p_min_band: 'silver',
      p_top_n: null
    });
    expect(codePayload('band', 'platinum', '')).toBe('comp_series_band_bad');
    expect(codePayload('top', '', '3')).toEqual({ p_rule: 'top', p_min_band: null, p_top_n: 3 });
    expect(codePayload('top', '', '0')).toBe('comp_series_top_bad');
    expect(codePayload('top', '', '51')).toBe('comp_series_top_bad');
    expect(codePayload('top', '', '2.5')).toBe('comp_series_top_bad');
  });

  it('reads codes, rules and groups as the database does', () => {
    expect(cleanCode(' bcdfghjk ')).toBe('BCDFGHJK');
    expect(cleanCode('short')).toBeNull();
    expect(ruleText(t, { rule: 'band', min_band: 'silver', top_n: null })).toBe('Silver or better');
    expect(ruleText(t, { rule: 'top', min_band: null, top_n: 3 })).toBe('Top 3 in each category');
    const p = (name: string, category: string) => ({
      stand: name,
      name,
      category,
      band: null,
      invited: false
    });
    expect(
      byCategory([p('a', '4-6'), p('b', '7-9'), p('c', '4-6')]).map(([c, x]) => [c, x.length])
    ).toEqual([
      ['4-6', 2],
      ['7-9', 1]
    ]);
    expect(goesThrough({ rule: 'band', min_band: 'silver' }, { band: 'gold', place: 4 })).toBe(
      true
    );
    expect(goesThrough({ rule: 'band', min_band: 'silver' }, { band: 'bronze', place: 1 })).toBe(
      false
    );
    expect(goesThrough({ rule: 'band', min_band: 'commended' }, { band: null, place: 1 })).toBe(
      false
    );
    expect(goesThrough({ rule: 'top', top_n: 2 }, { band: null, place: 2 })).toBe(true);
    expect(goesThrough({ rule: 'top', top_n: 2 }, { band: 'gold', place: 3 })).toBe(false);
  });
});
