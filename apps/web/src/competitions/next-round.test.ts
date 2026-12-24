// Levels that feed the next one (EV-90, EV-SF-d1): the code and the rule are checked on the
// phone before the database checks them again.
import { describe, expect, it } from 'vitest';
import { roundCode, ruleFrom } from './next-round';

describe('the next-round form (EV-90)', () => {
  it('reads a code as typed, or refuses it', () => {
    expect(roundCode(' bcdf ghjk ')).toBe('BCDFGHJK');
    expect(roundCode('BCDFGHJ')).toBeNull();
    expect(roundCode('BCDFGHJA')).toBeNull(); // no vowels in a code
    expect(roundCode('')).toBeNull();
  });

  it('reads the rule: a band, or the top 1 to 20 per category', () => {
    expect(ruleFrom('band', 'silver', '')).toEqual({ by: 'band', band: 'silver' });
    expect(ruleFrom('band', 'platinum', '')).toBeNull();
    expect(ruleFrom('top', '', ' 3 ')).toEqual({ by: 'top', n: 3 });
    expect(ruleFrom('top', '', 20)).toEqual({ by: 'top', n: 20 });
    expect(ruleFrom('top', '', 0)).toBeNull();
    expect(ruleFrom('top', '', 21)).toBeNull();
    expect(ruleFrom('top', '', '2.5')).toBeNull();
    expect(ruleFrom('luck', 'gold', 1)).toBeNull();
  });
});
