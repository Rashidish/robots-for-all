// Term dates for term moves (allowances AL-8, migration 0563): the form's checks and words.
import { describe, expect, it } from 'vitest';
import { isDay, MAX_TERM_STARTS, readTerms, termsWords } from './allowance-terms';

describe('term dates (AL-b3)', () => {
  it('reads days on lines or with commas, sorted without repeats, 14 days by default', () => {
    expect(readTerms('2027-04-07\n2027-01-13, 2027-04-07', '')).toEqual({
      starts: ['2027-01-13', '2027-04-07'],
      windowDays: 14
    });
    expect(readTerms('2027-01-13', '21')).toEqual({ starts: ['2027-01-13'], windowDays: 21 });
  });

  it('refuses no days, days that are not real, too many and a window outside 1 to 60', () => {
    expect(readTerms('  ', '')).toHaveProperty('problem');
    expect(readTerms('2027-02-30', '')).toHaveProperty('problem');
    expect(readTerms('13/01/2027', '')).toHaveProperty('problem');
    const many = Array.from({ length: MAX_TERM_STARTS + 1 }, (_, i) =>
      new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)
    ).join(',');
    expect(readTerms(many, '')).toHaveProperty('problem');
    expect(readTerms('2027-01-13', '0')).toHaveProperty('problem');
    expect(readTerms('2027-01-13', '61')).toHaveProperty('problem');
    expect(readTerms('2027-01-13', '1.5')).toHaveProperty('problem');
  });

  it('knows a real day', () => {
    expect(isDay('2028-02-29')).toBe(true);
    expect(isDay('2027-02-29')).toBe(false);
  });

  it('says a list in words', () => {
    expect(termsWords(['2027-01-13', '2027-04-07'], 14)).toBe(
      '13 January 2027, 7 April 2027 (first 14 days)'
    );
    expect(termsWords(['2027-01-13'], 1)).toBe('13 January 2027 (first 1 day)');
  });
});
