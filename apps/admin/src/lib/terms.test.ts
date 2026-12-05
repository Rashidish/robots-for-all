import { describe, expect, it } from 'vitest';
import { termForm } from './terms';

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe('school term form', () => {
  it('accepts a term, or empty dates to remove it', () => {
    expect(
      termForm(form({ year: '2027', term: '1', starts: '2027-01-14', ends: '2027-03-27' }))
    ).toEqual({ year: 2027, term: 1, starts: '2027-01-14', ends: '2027-03-27' });
    expect(termForm(form({ year: '2027', term: '2', starts: '', ends: '' }))).toEqual({
      year: 2027,
      term: 2,
      starts: null,
      ends: null
    });
  });

  it('says what is wrong', () => {
    const p = (o: Record<string, string>) => {
      const r = termForm(form(o));
      return 'problems' in r ? r.problems : [];
    };
    expect(p({ year: '2027', term: '5', starts: '2027-01-14', ends: '2027-03-27' })).toEqual([
      'Term: 1 to 4.'
    ]);
    expect(p({ year: '2027', term: '1', starts: '2027-03-27', ends: '2027-01-14' })).toEqual([
      'The term must end after it starts.'
    ]);
    expect(p({ year: '2027', term: '1', starts: '2026-12-01', ends: '2027-01-14' })).toEqual([
      'The term must start in its year.'
    ]);
    expect(p({ year: '2027', term: '1', starts: '2027-01-14', ends: '' })).toEqual([
      'Give both dates.'
    ]);
  });
});
