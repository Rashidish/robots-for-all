import { describe, expect, it } from 'vitest';
import { shownUse, splitsFor, useCsv, useQuery } from './use-report';

describe('devices, use and boards report (IR-8d1)', () => {
  it('reads the form, keeping only the splits the measure allows', () => {
    const q = useQuery(
      new URLSearchParams(
        'measure=board_flashes&month=2026-11&split=controller&split=item&f_country=za'
      ),
      '2026-12-21'
    );
    expect(q).toEqual({
      measure: 'board_flashes',
      month: '2026-11',
      splits: ['controller'],
      filters: { country: 'ZA' }
    });
    expect(useQuery(new URLSearchParams('measure=people'), '2027-01-05')).toEqual({
      measure: 'devices_active',
      month: '2026-12',
      splits: [],
      filters: {}
    });
    expect(splitsFor('hardware_share')).toContain('source');
  });

  it('shows values in words and writes CSV with hidden groups', () => {
    expect(shownUse('signed_in', true)).toBe('Yes');
    expect(shownUse('source', 'board')).toBe('Real board');
    expect(shownUse('country', 'other')).toBe('Other (small groups merged)');
    const q = useQuery(new URLSearchParams('measure=expansion_boards&split=profile'), '2026-12-21');
    expect(
      useCsv(
        q,
        [
          { cell: { profile: 'other' }, value: null, suppressed: true },
          { cell: { profile: 'l9110s-basic' }, value: 12, suppressed: false }
        ],
        10
      )
    ).toBe(
      'month,profile,expansion_boards (estimate)\r\n2026-11,Other (small groups merged),fewer than 10\r\n2026-11,l9110s-basic,12\r\n'
    );
  });
});
