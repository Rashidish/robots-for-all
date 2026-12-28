// Configuration → Modules → Allowances (allowances AL-12, AL-13; migrations 0553, 0554): the form's
// checks, the words, and when a change needs a second confirm.
import { describe, expect, it } from 'vitest';
import {
  ALLOWANCE_LIMITS,
  ALLOWANCE_WORDS,
  atOrOverShare,
  datesWords,
  dealValuesWords,
  groupWords,
  needsSecondConfirm,
  placeWords,
  previewWords,
  readDeal,
  readDealRule,
  ruleWords,
  readPackageValue,
  readDraft,
  type UsageRow,
  usageFor
} from './allowances';
import { LIMIT_BY_ID, LIMIT_HELP } from './limits';

const ORG = '0f6b1a52-5d0e-4c5b-9a3e-1b2c3d4e5f60';
const base = {
  limit: 'accounts.learners_per_class',
  value: '60',
  reason: 'Pilot term for the district'
};

describe('allowances screen (AL-d1)', () => {
  it('names the six allowance limits of the register', () => {
    for (const id of ALLOWANCE_LIMITS) {
      expect(LIMIT_BY_ID.get(id)).toBeDefined();
      expect(LIMIT_HELP[id]).toMatch(/^Allowance:/);
      expect(ALLOWANCE_WORDS[id]).toBeTruthy();
    }
  });

  it('reads each level’s place as set_allowance_value takes it', () => {
    expect(readDraft({ ...base, level: 'school_type', school_type: 'no_fee' })).toMatchObject({
      place: 'no_fee',
      org: null,
      value: 60,
      grace: 30
    });
    expect(readDraft({ ...base, level: 'quintile', quintile: '3' })).toMatchObject({ place: '3' });
    expect(readDraft({ ...base, level: 'province', province: 'Limpopo' })).toMatchObject({
      place: 'Limpopo'
    });
    expect(
      readDraft({ ...base, level: 'district', province: 'Limpopo', district: ' Vhembe ' })
    ).toMatchObject({ place: 'Limpopo/Vhembe' });
    expect(
      readDraft({
        ...base,
        level: 'organisation',
        organisation: ORG.toUpperCase(),
        ends: '2027-06-30'
      })
    ).toMatchObject({ place: null, org: ORG, ends: '2027-06-30' });
  });

  it('says what is wrong in plain words', () => {
    const problem = (f: Record<string, string>) => {
      const d = readDraft(f);
      return 'problem' in d ? d.problem : null;
    };
    expect(
      problem({ ...base, limit: 'helper.questions_per_day', level: 'quintile', quintile: '1' })
    ).toMatch(/six allowances/);
    expect(problem({ ...base, level: 'quintile', quintile: '6' })).toMatch(/quintile/);
    expect(problem({ ...base, level: 'province', province: 'Atlantis' })).toMatch(/province/);
    expect(problem({ ...base, level: 'district', province: 'Limpopo', district: 'a/b' })).toMatch(
      /district/
    );
    expect(problem({ ...base, level: 'organisation', organisation: ORG })).toMatch(/end date/);
    expect(
      problem({ ...base, level: 'organisation', organisation: 'x', ends: '2027-01-01' })
    ).toMatch(/id/);
    const l = LIMIT_BY_ID.get('accounts.learners_per_class');
    expect(
      problem({ ...base, level: 'quintile', quintile: '1', value: String((l?.ceiling ?? 0) + 1) })
    ).toMatch(/from/);
    expect(problem({ ...base, level: 'quintile', quintile: '1', value: 'ten' })).toMatch(
      /whole number/
    );
    expect(
      problem({
        ...base,
        level: 'quintile',
        quintile: '1',
        starts: '2027-02-01',
        ends: '2027-01-01'
      })
    ).toMatch(/after the start/);
    expect(problem({ ...base, level: 'quintile', quintile: '1', grace: '400' })).toMatch(/grace/);
    expect(problem({ ...base, level: 'quintile', quintile: '1', reason: 'short' })).toMatch(
      /reason/
    );
  });

  it('puts places, dates and the preview into words', () => {
    const row = {
      school_type: null,
      quintile: null,
      province: 'Limpopo',
      district: 'Vhembe',
      organisation_id: null
    };
    expect(placeWords({ ...row, level: 'district' })).toBe('Schools and clubs in Vhembe, Limpopo');
    expect(placeWords({ ...row, level: 'school_type', school_type: 'no_fee' })).toMatch(
      /quintiles 1 to 3/
    );
    expect(datesWords({ starts_on: null, ends_on: null, grace_days: 30 })).toBe('No end date');
    expect(datesWords({ starts_on: '2027-01-15', ends_on: '2027-12-01', grace_days: 30 })).toBe(
      'From 2027-01-15 to 2027-12-01, then 30 days’ grace'
    );
    const p = { organisations: 214, over: 12, over_list: [], set_now: null, platform: 40 };
    expect(previewWords(p)).toBe(
      'This change affects 214 schools and clubs; 12 are over the new value.'
    );
    expect(previewWords({ ...p, organisations: 1, over: 0 })).toBe(
      'This change affects 1 school or club; none is over the new value.'
    );
  });

  it('asks for a second confirm only when the value is lowered for many (AL-13)', () => {
    const p = { organisations: 214, over: 0, over_list: [], set_now: null, platform: 40 };
    expect(needsSecondConfirm(30, p)).toBe(true);
    expect(needsSecondConfirm(60, p)).toBe(false);
    expect(needsSecondConfirm(60, { ...p, set_now: 80 })).toBe(true);
    expect(needsSecondConfirm(30, { ...p, organisations: 1 })).toBe(false);
  });
});

describe('usage report words (AL-d2a)', () => {
  const r = (over: Partial<UsageRow>): UsageRow => ({
    limit: 'accounts.learners_per_class',
    by: 'kind',
    group: 'school',
    organisations: 10,
    at: 2,
    over: 1,
    ...over
  });

  it('names groups in plain words', () => {
    expect(groupWords('grade', '3-4')).toBe('Grades 3–4');
    expect(groupWords('grade', 'R-2')).toBe('Grades R–2');
    expect(groupWords('grade', 'ages 8-12')).toBe('Ages 8–12');
    expect(groupWords('school_type', 'no_fee')).toBe('No-fee (quintiles 1 to 3)');
    expect(groupWords('province', 'unknown')).toBe('Not given');
    expect(groupWords('province', 'Limpopo')).toBe('Limpopo');
  });

  it('gives the share at or over', () => {
    expect(atOrOverShare(r({}))).toBe(30);
    expect(atOrOverShare(r({ organisations: 0, at: 0, over: 0 }))).toBe(0);
  });

  it('groups one allowance’s rows in order, the biggest group first', () => {
    const rows = [
      r({ by: 'province', group: 'Gauteng', organisations: 3 }),
      r({ by: 'province', group: 'Limpopo', organisations: 7 }),
      r({ by: 'kind', group: 'club', organisations: 2 }),
      r({ limit: 'accounts.grades_per_organisation', by: 'grade', group: '3-4' })
    ];
    const g = usageFor(rows, 'accounts.learners_per_class');
    expect(g.map((x) => x.by)).toEqual(['kind', 'province']);
    expect(g[1]?.rows.map((x) => x.group)).toEqual(['Limpopo', 'Gauteng']);
  });
});

describe('sponsor deal form (AL-e1)', () => {
  const SP = '11111111-1111-4111-8111-111111111111';
  const A = '22222222-2222-4222-8222-222222222222';
  const B = '33333333-3333-4333-8333-333333333333';
  const base = {
    sponsor: SP,
    name: 'Limpopo reading',
    'value_accounts.learners_per_class': '80',
    organisations: `${A}\n${B}, ${A.toUpperCase()}`,
    ends: '2027-12-31',
    reason: 'Sponsor pays for bigger classes'
  };

  it('reads a deal, leaving blank values out and ids once', () => {
    const d = readDeal(base);
    expect(d).toMatchObject({
      id: null,
      values: { 'accounts.learners_per_class': 80 },
      orgs: [A, B],
      starts: null,
      grace: 30
    });
  });

  it('refuses what the database would refuse', () => {
    expect(readDeal({ ...base, sponsor: 'x' })).toHaveProperty('problem');
    expect(readDeal({ ...base, 'value_accounts.learners_per_class': '' })).toEqual({
      problem: 'Give the deal at least one value.'
    });
    expect(readDeal({ ...base, 'value_accounts.learners_per_class': '4.5' })).toHaveProperty(
      'problem'
    );
    expect(readDeal({ ...base, organisations: 'not-an-id' })).toHaveProperty('problem');
    expect(readDeal({ ...base, ends: '' })).toHaveProperty('problem');
    expect(readDeal({ ...base, starts: '2028-01-01' })).toEqual({
      problem: 'The end date comes after the start.'
    });
    expect(readDeal({ ...base, reason: 'short' })).toHaveProperty('problem');
  });

  it('puts a deal’s values in words', () => {
    expect(
      dealValuesWords({
        'accounts.learners_per_class': 80,
        'accounts.teachers_per_organisation': 2
      })
    ).toBe(
      `${ALLOWANCE_WORDS['accounts.teachers_per_organisation']}: 2; ${ALLOWANCE_WORDS['accounts.learners_per_class']}: 80`
    );
  });
});

describe('package value form (AL-b2)', () => {
  const base = {
    package: 'programme',
    limit: 'accounts.learners_per_class',
    value: '80',
    reason: 'Programme schools teach bigger classes'
  };
  it('reads a value with optional dates and the default grace', () => {
    expect(readPackageValue(base)).toEqual({
      pkg: 'programme',
      limit: 'accounts.learners_per_class',
      value: 80,
      starts: null,
      ends: null,
      grace: 30,
      reason: 'Programme schools teach bigger classes'
    });
    expect(
      readPackageValue({ ...base, starts: '2027-01-01', ends: '2027-12-31', grace: '0' })
    ).toMatchObject({
      starts: '2027-01-01',
      ends: '2027-12-31',
      grace: 0
    });
  });
  it('gives the first problem in plain words', () => {
    expect(readPackageValue({ ...base, package: 'Bad Id' })).toEqual({
      problem: 'Choose a package.'
    });
    expect(readPackageValue({ ...base, limit: 'helper.questions_per_day' })).toHaveProperty(
      'problem'
    );
    expect(readPackageValue({ ...base, value: '1.5' })).toEqual({
      problem: 'Give a whole number.'
    });
    expect(readPackageValue({ ...base, value: '999999' })).toHaveProperty('problem');
    expect(readPackageValue({ ...base, starts: '2027-02-01', ends: '2027-01-01' })).toEqual({
      problem: 'The end date comes after the start.'
    });
    expect(readPackageValue({ ...base, reason: 'short' })).toHaveProperty('problem');
  });
});

describe('sponsor deal by a rule (AL-e2)', () => {
  const base = {
    sponsor: '00000000-0000-4000-8000-000000000099',
    name: 'Vhembe no-fee schools',
    'value_accounts.learners_per_class': '80',
    ends: '2027-12-31',
    reason: 'Sponsor pays for bigger classes',
    rule_q1: 'yes',
    rule_q2: 'yes',
    rule_q3: 'yes',
    rule_province: 'Limpopo',
    rule_district: 'Vhembe',
    rule_up_to: '20'
  };
  it('reads the rule with the deal', () => {
    const d = readDealRule(base);
    expect(d).toMatchObject({
      rule: { quintiles: [1, 2, 3], province: 'Limpopo', district: 'Vhembe' },
      upTo: 20,
      values: { 'accounts.learners_per_class': 80 }
    });
    if ('rule' in d)
      expect(ruleWords(d.rule, d.upTo)).toBe(
        'Quintile 1, 2 and 3 schools in Vhembe, Limpopo, up to 20'
      );
    expect(ruleWords({ kind: 'club', province: 'Gauteng' }, 5)).toBe('Clubs in Gauteng, up to 5');
  });
  it('gives the first problem in plain words', () => {
    expect(readDealRule({ ...base, rule_up_to: '0' })).toEqual({
      problem: 'A rule picks 1 to 500 schools or clubs.'
    });
    expect(readDealRule({ ...base, rule_kind: 'club' })).toEqual({
      problem: 'Quintiles are for schools.'
    });
    expect(readDealRule({ ...base, rule_province: '' })).toEqual({
      problem: 'A district needs its province.'
    });
    expect(
      readDealRule({
        ...base,
        rule_q1: '',
        rule_q2: '',
        rule_q3: '',
        rule_province: '',
        rule_district: ''
      })
    ).toEqual({ problem: 'Give the rule a kind, quintiles, a province or a district.' });
    expect(readDealRule({ ...base, name: 'x' })).toHaveProperty('problem');
  });
});
