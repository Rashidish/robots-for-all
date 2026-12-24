// Rounds of a series (EV-90, EV-SF-d1): the organiser's forms on /competitions/series/.
import { describe, expect, it } from 'vitest';
import {
  byCategory,
  cleanCode,
  goingCount,
  type RoundProject,
  ruleForm,
  rulePayload
} from './series';

const p = (name: string, category: string, goes: boolean): RoundProject => ({
  id: name,
  name,
  category,
  final: 50,
  band: null,
  goes
});

describe('rounds of a series (EV-90)', () => {
  it('turns the rule into its form and back', () => {
    expect(ruleForm(null)).toEqual({ by: 'none', band: 'gold', top: '3' });
    expect(ruleForm({ by: 'top', top: 5 })).toMatchObject({ by: 'top', top: '5' });
    expect(ruleForm({ by: 'band', band: 'silver' })).toMatchObject({ by: 'band', band: 'silver' });
    expect(rulePayload({ by: 'none', band: 'gold', top: '3' })).toBeNull();
    expect(rulePayload({ by: 'top', band: 'gold', top: '4' })).toEqual({ by: 'top', top: 4 });
    expect(rulePayload({ by: 'band', band: 'bronze', top: '' })).toEqual({
      by: 'band',
      band: 'bronze'
    });
    expect(rulePayload({ by: 'top', band: 'gold', top: '0' })).toBeUndefined();
    expect(rulePayload({ by: 'top', band: 'gold', top: '2.5' })).toBeUndefined();
    expect(rulePayload({ by: 'top', band: 'gold', top: '51' })).toBeUndefined();
  });

  it('cleans a typed code', () => {
    expect(cleanCode(' bcd-fgh 2345 ')).toBe('BCDFGH2345');
    expect(cleanCode('—')).toBe('');
  });

  it('groups projects by category and counts who goes', () => {
    const list = [p('Car', '4-6', true), p('Arm', '7-9', false), p('Kite', '4-6', false)];
    expect(byCategory(list).map(([c, ps]) => [c, ps.map((x) => x.name)])).toEqual([
      ['4-6', ['Car', 'Kite']],
      ['7-9', ['Arm']]
    ]);
    expect(goingCount(list)).toBe(1);
  });
});
