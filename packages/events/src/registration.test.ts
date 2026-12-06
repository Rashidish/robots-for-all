import { describe, expect, it } from 'vitest';
import { categories, consents, registrationV2 } from './blocks';
import {
  categoryOf,
  isChild,
  missingConsents,
  yearsOf,
  type CategorySettings
} from './registration';

// The Robotics for Good 2026–27 split as an example (EV-g): Junior born 2011–2016, Senior 2007–2010.
const RFG: CategorySettings = {
  by: 'birth_year',
  ranges: [
    { id: 'junior', from: 2011, to: 2016 },
    { id: 'senior', from: 2007, to: 2010 }
  ]
};

describe('categories (EV-11)', () => {
  it('goes by the oldest member', () => {
    expect(categoryOf([2012, 2014], RFG, 2027)).toBe('junior');
    expect(categoryOf([2012, 2010, 2015], RFG, 2027)).toBe('senior');
    expect(categoryOf([2005], RFG, 2027)).toBeNull();
    expect(categoryOf([], RFG, 2027)).toBeNull();
  });
  it('counts age on 31 December of the event year', () => {
    const byAge: CategorySettings = {
      by: 'age',
      ranges: [
        { id: 'under_twelve', from: 8, to: 11 },
        { id: 'under_fifteen', from: 12, to: 14 }
      ]
    };
    expect(categoryOf([2015], byAge, 2026)).toBe('under_twelve');
    expect(categoryOf([2014, 2016], byAge, 2026)).toBe('under_fifteen');
    expect(yearsOf({ id: 'under_twelve', from: 8, to: 11 }, 'age', 2026)).toEqual([
      2015, 2016, 2017, 2018
    ]);
    expect(
      yearsOf(RFG.ranges[1] as CategorySettings['ranges'][number], 'birth_year', 2026)
    ).toEqual([2007, 2008, 2009, 2010]);
  });
  it('refuses overlapping, back-to-front and out-of-range categories', () => {
    const ok = categories.settings.safeParse(RFG);
    expect(ok.success).toBe(true);
    const overlap = categories.settings.safeParse({
      by: 'birth_year',
      ranges: [
        { id: 'junior', from: 2010, to: 2016 },
        { id: 'senior', from: 2007, to: 2010 }
      ]
    });
    expect(JSON.stringify(overlap.error?.issues)).toMatch(/ranges overlap/);
    expect(
      categories.settings.safeParse({ by: 'age', ranges: [{ id: 'open', from: 20, to: 10 }] })
        .success
    ).toBe(false);
    expect(
      categories.settings.safeParse({ by: 'age', ranges: [{ id: 'open', from: 10, to: 2000 }] })
        .success
    ).toBe(false);
  });
});

describe('registration v2 (EV-10)', () => {
  const good = {
    platform_teams: true,
    guest_teams: true,
    team_min: 2,
    team_max: 8,
    fields: [
      'team_name',
      'member_names',
      'birth_year',
      'school',
      'province',
      'coach_name',
      'coach_email'
    ],
    coach_min_age: 18,
    deadline_days: 7,
    max_teams: 40,
    approval: true
  };
  it('takes up to 8 members and a fixed list of fields', () => {
    expect(registrationV2.settings.safeParse(good).success).toBe(true);
    expect(registrationV2.settings.safeParse({ ...good, team_max: 9 }).success).toBe(false);
    expect(
      registrationV2.settings.safeParse({ ...good, fields: [...good.fields, 'id_number'] }).success
    ).toBe(false);
    expect(registrationV2.settings.safeParse({ ...good, coach_min_age: 16 }).success).toBe(false);
  });
  it('needs a team name, a coach for guest teams, and someone allowed to register', () => {
    const issues = (s: unknown) =>
      JSON.stringify(registrationV2.settings.safeParse(s).error?.issues ?? []);
    expect(issues({ ...good, fields: ['member_names', 'coach_name', 'coach_email'] })).toMatch(
      /team name/
    );
    expect(issues({ ...good, fields: ['team_name'] })).toMatch(/coach name and email/);
    expect(issues({ ...good, fields: ['team_name'], guest_teams: false })).toBe('[]');
    expect(issues({ ...good, platform_teams: false, guest_teams: false })).toMatch(
      /platform teams, guest teams or both/
    );
  });
});

describe('consents (EV-12)', () => {
  it('always asks consent to take part, a parent’s for children', () => {
    expect(
      consents.settings.safeParse({
        kinds: ['take_part'],
        wording_version: 1,
        parent_for_children: true
      }).success
    ).toBe(true);
    expect(
      consents.settings.safeParse({
        kinds: ['media_organiser'],
        wording_version: 1,
        parent_for_children: true
      }).success
    ).toBe(false);
    expect(
      consents.settings.safeParse({
        kinds: ['take_part'],
        wording_version: 1,
        parent_for_children: false
      }).success
    ).toBe(false);
    expect(isChild(2012, 2027)).toBe(true);
    expect(isChild(2009, 2027)).toBe(false);
    expect(isChild(null, 2027)).toBe(true);
  });
  it('lists what each member still needs at the current wording', () => {
    const members = [
      {
        id: 'a',
        consents: [
          { kind: 'take_part' as const, version: 2 },
          { kind: 'media_outside_body' as const, version: 2 }
        ]
      },
      { id: 'b', consents: [{ kind: 'take_part' as const, version: 1 }] }
    ];
    expect(missingConsents(members, ['take_part', 'media_outside_body'], 2)).toEqual([
      { member: 'b', kind: 'take_part' },
      { member: 'b', kind: 'media_outside_body' }
    ]);
  });
});
