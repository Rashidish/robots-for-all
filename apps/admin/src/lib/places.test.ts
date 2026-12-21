import { describe, expect, it } from 'vitest';
import { placeQuery, placesCsv, shownPlace } from './places';

describe('where active users are (IR-7b1)', () => {
  it('reads the form: last month by default, known splits only, at most three', () => {
    expect(placeQuery(new URLSearchParams(), '2026-01-15')).toEqual({
      measure: 'active_users_place',
      month: '2025-12',
      splits: [],
      filters: {}
    });
    const q = placeQuery(
      new URLSearchParams(
        'month=2026-11&split=country&split=region&split=suburb&split=city&split=user_type&f_country=za'
      ),
      '2026-12-21'
    );
    expect(q).toEqual({
      measure: 'active_users_place',
      month: '2026-11',
      splits: ['region', 'city'],
      filters: { country: 'ZA' }
    });
    // IR-7b2a: at the users' sites, the suburb split is allowed and the country isn't.
    expect(
      placeQuery(
        new URLSearchParams('measure=active_users_site_suburb&split=country&split=suburb'),
        '2026-12-21'
      )
    ).toEqual({
      measure: 'active_users_site_suburb',
      month: '2026-11',
      splits: ['suburb'],
      filters: {}
    });
  });

  it('shows other, not known and user types in words', () => {
    expect(shownPlace('city', 'other')).toBe('Other (small groups merged)');
    expect(shownPlace('region', null)).toBe('Not known');
    expect(shownPlace('user_type', 'learner')).toBe('Learners');
    expect(shownPlace('city', 'Durban')).toBe('Durban');
  });

  it('writes CSV with hidden groups in words', () => {
    const csv = placesCsv(
      { measure: 'active_users_place', month: '2026-11', splits: ['city'], filters: {} },
      [
        { cell: { city: 'other' }, value: null, suppressed: true },
        { cell: { city: 'Cape Town, CBD' }, value: 20, suppressed: false }
      ],
      10
    );
    expect(csv).toBe(
      'month,city,active users (approximate)\r\n2026-11,Other (small groups merged),fewer than 10\r\n2026-11,"Cape Town, CBD",20\r\n'
    );
  });
});
