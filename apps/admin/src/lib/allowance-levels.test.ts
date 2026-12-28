import { describe, expect, it } from 'vitest';
import { allowanceWhen, allowanceWhere, parseAllowanceLevel } from './allowance-levels';

const base = {
  level: 'kind',
  match: 'school',
  org: '',
  value: '30',
  starts: '',
  ends: '',
  grace: ''
};
const ORG = '00000000-0000-4000-8000-000000000001';

describe('allowance levels form (AL-b1)', () => {
  it('reads a value for a level', () => {
    expect(parseAllowanceLevel(base)).toEqual({
      input: {
        level: 'kind',
        match: 'school',
        org: null,
        value: 30,
        starts: null,
        ends: null,
        grace: null
      }
    });
  });

  it('an exception needs a school and an end date', () => {
    expect(parseAllowanceLevel({ ...base, level: 'organisation', org: 'x' })).toEqual({
      problem: 'Give the school’s or club’s id.'
    });
    expect(parseAllowanceLevel({ ...base, level: 'organisation', org: ORG })).toEqual({
      problem: 'An exception needs an end date.'
    });
    const ok = parseAllowanceLevel({
      ...base,
      level: 'organisation',
      org: ORG,
      ends: '2027-12-31'
    });
    expect(ok).toMatchObject({ input: { match: null, org: ORG, ends: '2027-12-31' } });
  });

  it('refuses what the database would', () => {
    expect(parseAllowanceLevel({ ...base, match: 'family' })).toHaveProperty('problem');
    expect(parseAllowanceLevel({ ...base, level: 'school_type', match: 'q9' })).toHaveProperty(
      'problem'
    );
    expect(parseAllowanceLevel({ ...base, value: '2.5' })).toHaveProperty('problem');
    expect(
      parseAllowanceLevel({ ...base, starts: '2027-02-01', ends: '2027-01-01' })
    ).toHaveProperty('problem');
    expect(parseAllowanceLevel({ ...base, grace: '400' })).toHaveProperty('problem');
    expect(parseAllowanceLevel({ ...base, level: 'province', match: '' })).toHaveProperty(
      'problem'
    );
  });

  it('says where and when in words', () => {
    expect(
      allowanceWhere({
        level: 'school_type',
        match: 'q2',
        organisation: null,
        organisation_id: null
      })
    ).toBe('Quintile 2');
    expect(
      allowanceWhere({
        level: 'organisation',
        match: null,
        organisation: 'Sizwe Primary',
        organisation_id: ORG
      })
    ).toBe('Exception: Sizwe Primary');
    expect(allowanceWhen({ starts_on: null, ends_on: '2027-12-31', grace_days: 30 })).toBe(
      'from now to 2027-12-31, then 30 days’ grace'
    );
  });
});
