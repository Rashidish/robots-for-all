import { describe, expect, it } from 'vitest';
import { bars, totalShown, valueLabel, type Words } from './snapshot';

const w: Words = {
  notGiven: 'Not given',
  fewer: 'fewer than 10',
  quintile: (n) => `Quintile ${n}`,
  grade: (g) => (g === '0' ? 'Grade R' : `Grade ${g}`),
  values: { 'gender:female': 'Female', 'gender:male': 'Male' },
  country: (c) => (c === 'za' ? 'South Africa' : c.toUpperCase())
};
const f = (n: number) => String(n);
const range = { from: '2026-10-01', to: '2026-12-31' };

describe('impact page figures (IR-6)', () => {
  it('puts words on split values', () => {
    expect(valueLabel('province', 'Gauteng', w)).toBe('Gauteng');
    expect(valueLabel('quintile', '2', w)).toBe('Quintile 2');
    expect(valueLabel('grade', '0', w)).toBe('Grade R');
    expect(valueLabel('language', 'zu', w)).toBe('isiZulu');
    expect(valueLabel('gender', 'female', w)).toBe('Female');
    expect(valueLabel('gender', null, w)).toBe('Not given');
    // IR-7b2b3: the kind of a place measure is its country, named in words.
    expect(valueLabel('kind', 'za', w, 'active_users_place')).toBe('South Africa');
    expect(valueLabel('kind', 'za', w, 'devices_active')).toBe('South Africa');
    expect(valueLabel('kind', 'school', w, 'organisations')).toBe('school');
  });

  it('bars: biggest first, hidden groups and not given last, hidden ones have no bar', () => {
    const out = bars(
      {
        measure: 'learners_enrolled',
        split: 'gender',
        ...range,
        rows: [
          { key: null, value: 40 },
          { key: 'male', value: 100 },
          { key: 'female', value: 200 }
        ]
      },
      w,
      f
    );
    expect(out).toEqual([
      { label: 'Female', shown: '200', percent: 100 },
      { label: 'Male', shown: '100', percent: 50 },
      { label: 'Not given', shown: '40', percent: 20 }
    ]);
    const hidden = bars(
      { measure: 'prints', split: 'province', ...range, rows: [{ key: 'Limpopo', value: null }] },
      w,
      f
    );
    expect(hidden).toEqual([{ label: 'Limpopo', shown: 'fewer than 10', percent: 0 }]);
  });

  it('totals say "fewer than" when hidden or empty', () => {
    const t = { measure: 'prints' as const, split: null, ...range };
    expect(totalShown({ ...t, rows: [{ key: null, value: 1200 }] }, w, f)).toBe('1200');
    expect(totalShown({ ...t, rows: [{ key: null, value: null }] }, w, f)).toBe('fewer than 10');
    expect(totalShown({ ...t, rows: [] }, w, f)).toBe('fewer than 10');
  });
});
