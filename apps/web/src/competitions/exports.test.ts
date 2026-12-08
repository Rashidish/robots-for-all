import { describe, expect, it } from 'vitest';
import {
  cell,
  field,
  hasGuestWinners,
  listCsv,
  participationCsv,
  reportValue,
  withGuestNames
} from './exports';

describe('event exports (EV-27)', () => {
  it('keeps typed text from running as a spreadsheet formula, and quotes when needed', () => {
    expect(field('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(field('@team')).toBe("'@team");
    expect(field('-5')).toBe('-5');
    expect(field('Bolts, Nuts')).toBe('"Bolts, Nuts"');
    expect(field('Bolts')).toBe('Bolts');
  });

  it('writes list files with a header row and readable cells', () => {
    expect(cell(['judge', 'referee'])).toBe('judge, referee');
    expect(cell(true)).toBe('yes');
    expect(cell(null)).toBe('');
    expect(
      listCsv('judging_panel', [{ name: 'Sipho', roles: ['judge'], head: true, panel: null }])
    ).toBe('name,roles,head,panel\r\nSipho,judge,yes,\r\n');
  });

  it('writes withheld counts as "fewer than"', () => {
    const csv = participationCsv(
      {
        teams: 2,
        female: null,
        by_category: [{ category: '4-6', participants: 12, female: null, male: null }]
      },
      'fewer than 10'
    );
    expect(csv.split('\r\n')).toEqual([
      'count,value',
      'teams,2',
      'female,fewer than 10',
      '',
      'category,participants,female,male',
      '4-6,12,fewer than 10,fewer than 10',
      ''
    ]);
    expect(reportValue(null, 'fewer than 10')).toBe('fewer than 10');
    expect(reportValue(0, 'x')).toBe('0');
  });
});

describe('guest winners’ names (EV-f part 3c)', () => {
  const T = '00000000-0000-4000-8000-0000000000e3';
  const winners = [
    { category: 'junior', place: 1, team: 'Rhinos', members: '', guest_team: T, shared: [1, 3] },
    { category: 'junior', place: 2, team: 'Bolts', members: 'Amo, Zee' }
  ];
  const names = [
    { team: T, seat: 3, name: 'Thandi M' },
    { team: T, seat: 1, name: 'Ana D' },
    { team: T, seat: 2, name: 'Sipho N' },
    { team: 'other', seat: 1, name: 'Nobody' }
  ];
  it('names only the shared seats, in seat order, and counts the rest', () => {
    const out = withGuestNames(winners, names, 'Names not shared');
    expect(out[0]?.['members']).toBe('Ana D, Thandi M, Names not shared: 1');
    expect(out[1]).toBe(winners[1]);
    expect(JSON.stringify(out)).not.toContain('Sipho');
  });
  it('shares nothing when no seat may be shared', () => {
    const out = withGuestNames([{ ...winners[0], shared: [] }], names, 'Names not shared');
    expect(out[0]?.['members']).toBe('Names not shared: 3');
  });
  it('knows when the names must be opened', () => {
    expect(hasGuestWinners(winners)).toBe(true);
    expect(hasGuestWinners([winners[1] ?? {}])).toBe(false);
    expect(hasGuestWinners(null)).toBe(false);
  });
});

describe('results per category (EV-11)', () => {
  it('keeps each category together, by place', () => {
    const csv = listCsv('results', [
      { place: 1, team: 'Gears', category: 'senior', value: 50, decided_by: null },
      { place: 2, team: 'Nuts', category: 'junior', value: 60, decided_by: 'total' },
      { place: 1, team: 'Bolts', category: 'junior', value: 60, decided_by: null }
    ]);
    expect(csv.split('\r\n').slice(1, 4)).toEqual([
      '1,Bolts,junior,60,',
      '2,Nuts,junior,60,total',
      '1,Gears,senior,50,'
    ]);
  });
});
