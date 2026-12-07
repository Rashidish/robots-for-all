import { describe, expect, it } from 'vitest';
import { cell, field, listCsv, participationCsv, reportValue } from './exports';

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
