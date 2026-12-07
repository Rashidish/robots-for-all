import { describe, expect, it } from 'vitest';
import * as blocks from '../../../../packages/events/src/blocks';
import {
  CATEGORY_IDS,
  cleanCode,
  CONSENT_KINDS,
  consentsMissing,
  emptySetup,
  emptyTeam,
  GUEST_FIELDS,
  type GuestSetup,
  PROVINCES,
  registerLink,
  setupFrom,
  setupProblems,
  setupSettings,
  teamBody,
  teamProblems
} from './guests';

const setup = (over: Partial<GuestSetup> = {}): GuestSetup => ({ ...emptySetup(2027), ...over });
const parse = (s: GuestSetup) => {
  const out = setupSettings(s);
  return {
    registration: blocks.registrationV2.settings.safeParse(out['registration']).success,
    consents: blocks.consents.settings.safeParse(out['consents']).success,
    categories:
      out['categories'] === undefined ||
      blocks.categories.settings.safeParse(out['categories']).success
  };
};
const allValid = { registration: true, consents: true, categories: true };

describe('guest team settings (EV-10 to EV-12)', () => {
  it('keeps the lists the same as the blocks and the certificate service', () => {
    expect(GUEST_FIELDS).toEqual(blocks.GUEST_FIELDS);
    expect(CATEGORY_IDS).toEqual(blocks.CATEGORY_IDS);
    expect(CONSENT_KINDS).toEqual(blocks.CONSENT_KINDS);
    expect(PROVINCES).toHaveLength(9);
  });

  it('a form without problems makes settings the block schemas accept', () => {
    const forms = [
      setup(),
      setup({
        fields: [...GUEST_FIELDS],
        by: 'birth_year',
        ranges: [
          { id: 'junior', from: 2011, to: 2016 },
          { id: 'senior', from: 2007, to: 2010 }
        ],
        consents: ['media_organiser', 'take_part'],
        approval: false,
        platformTeams: true
      }),
      setup({ by: 'age', ranges: [{ id: 'open', from: 8, to: 19 }], teamMin: 2, teamMax: 8 })
    ];
    for (const f of forms) {
      expect(setupProblems(f)).toEqual([]);
      expect(parse(f)).toEqual(allValid);
    }
    // Fields and consents are stored in the library's order, whatever order they were ticked.
    expect(setupSettings(forms[1] ?? setup())['consents']).toMatchObject({
      kinds: ['take_part', 'media_organiser']
    });
  });

  it.each([
    [{ teamMin: 5, teamMax: 2 }, 'guest_bad_size'],
    [{ teamMax: 9 }, 'guest_bad_size'],
    [{ fields: ['member_names', 'coach_name', 'coach_email'] }, 'guest_needs_team_name'],
    [{ fields: ['team_name', 'coach_email'] }, 'guest_needs_coach'],
    [{ guestTeams: false, platformTeams: false }, 'guest_needs_who'],
    [{ deadlineDays: 61 }, 'guest_bad_deadline'],
    [{ maxTeams: 1 }, 'guest_bad_max'],
    [{ consents: ['media_organiser'] }, 'guest_needs_take_part'],
    [{ wording: 0 }, 'guest_bad_wording'],
    [{ year: 1999 }, 'guest_bad_year'],
    [{ by: 'age' as const, ranges: [] }, 'guest_bad_ranges'],
    [{ by: 'age' as const, ranges: [{ id: 'open', from: 2, to: 19 }] }, 'guest_bad_ranges'],
    [
      { by: 'birth_year' as const, ranges: [{ id: 'nope', from: 2010, to: 2012 }] },
      'guest_bad_ranges'
    ],
    [
      {
        by: 'age' as const,
        ranges: [
          { id: 'junior', from: 8, to: 12 },
          { id: 'senior', from: 12, to: 19 }
        ]
      },
      'guest_ranges_overlap'
    ],
    [
      {
        by: 'age' as const,
        ranges: [{ id: 'open', from: 8, to: 19 }],
        fields: ['team_name', 'coach_name', 'coach_email']
      },
      'guest_needs_birth_year'
    ]
  ])('finds the problem %#', (over, problem) => {
    const f = setup(over);
    expect(setupProblems(f)).toContain(problem);
    // And the block schemas refuse it too (the year and birth-year rules are the site's own).
    if (problem !== 'guest_bad_year' && problem !== 'guest_needs_birth_year')
      expect(parse(f)).not.toEqual(allValid);
  });

  it('reads stored settings back into the form', () => {
    const f = setup({
      by: 'age',
      ranges: [{ id: 'open', from: 8, to: 19 }],
      consents: ['take_part', 'results_public']
    });
    expect(setupFrom(setupSettings(f), 2027, 2026)).toEqual(f);
    expect(setupFrom({}, null, 2026)).toEqual(emptySetup(2026));
  });

  it('a link and a code a coach can type', () => {
    expect(registerLink('https://robotsforall.org.za', 'ABCDEFGH23')).toBe(
      'https://robotsforall.org.za/events/register/#ABCDEFGH23'
    );
    expect(cleanCode(' abcde-fgh23 ')).toBe('ABCDEFGH23');
    expect(cleanCode('ABCDEFGH1O')).toBeNull();
  });
});

describe('the coach’s registration form', () => {
  const asked = {
    fields: ['team_name', 'member_names', 'birth_year', 'province', 'coach_name', 'coach_email'],
    team_min: 2,
    team_max: 4
  };
  const good = () => ({
    ...emptyTeam(2),
    name: 'Bolt Rhinos',
    province: 'GP',
    coachName: 'Thandi Mokoena',
    adult: true,
    members: [
      { name: 'Sipho Dlamini', birthYear: '2013', gender: 'female' as const },
      { name: 'Ayesha Patel', birthYear: '2014', gender: 'female' as const }
    ]
  });

  it('sends exactly the fields asked', () => {
    expect(teamProblems(good(), asked, 2027)).toEqual([]);
    expect(teamBody('ABCDEFGH23', { ...good(), school: 'ignored' }, asked)).toEqual({
      code: 'ABCDEFGH23',
      adult: true,
      team: { name: 'Bolt Rhinos', province: 'GP' },
      coach_name: 'Thandi Mokoena',
      members: [
        { name: 'Sipho Dlamini', birth_year: 2013, gender: 'female' },
        { name: 'Ayesha Patel', birth_year: 2014, gender: 'female' }
      ]
    });
    const few = { fields: ['team_name'], team_min: 1, team_max: 8 };
    expect(teamBody('ABCDEFGH23', good(), few)).toEqual({
      code: 'ABCDEFGH23',
      adult: true,
      team: { name: 'Bolt Rhinos' },
      // Gender is always sent (EV-f part 3), whatever else the event asks.
      members: [{ gender: 'female' }, { gender: 'female' }]
    });
  });

  it.each([
    [{ adult: false }, 'guest_coach_adult'],
    [{ name: '!' }, 'guest_team_name_bad'],
    [{ province: 'XX' }, 'guest_province_bad'],
    [{ coachName: 'T' }, 'guest_coach_name_bad'],
    [
      { members: [{ name: 'Sipho Dlamini', birthYear: '2013', gender: 'female' as const }] },
      'guest_bad_size'
    ],
    [
      {
        members: [
          { name: 'Sipho 2', birthYear: '2013', gender: 'female' as const },
          { name: 'Ayesha Patel', birthYear: '2014', gender: 'female' as const }
        ]
      },
      'guest_member_name_bad'
    ],
    [
      {
        members: [
          { name: 'Sipho Dlamini', birthYear: '2025', gender: 'female' as const },
          { name: 'Ayesha Patel', birthYear: 'x', gender: 'female' as const }
        ]
      },
      'guest_member_year_bad'
    ],
    [
      {
        members: [
          { name: 'Sipho Dlamini', birthYear: '2013', gender: '' as const },
          { name: 'Ayesha Patel', birthYear: '2014', gender: 'male' as const }
        ]
      },
      'guest_member_gender_bad'
    ]
  ])('finds the problem %#', (over, problem) => {
    expect(teamProblems({ ...good(), ...over }, asked, 2027)).toContain(problem);
  });

  it('lists the consents a member still needs', () => {
    const m = {
      id: 'm',
      seat: 1,
      birth_year: 2013,
      child: true,
      consents: ['take_part'],
      needed: ['take_part', 'media_organiser']
    };
    expect(consentsMissing(m)).toEqual(['media_organiser']);
  });
});
