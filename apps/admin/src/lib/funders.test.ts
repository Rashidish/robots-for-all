import { describe, expect, it } from 'vitest';
import {
  byStage,
  type FunderRow,
  formatRand,
  fundersCsv,
  organisationFromForm,
  rand,
  sortForView,
  todaySA,
  viewRows,
  website
} from './funders';
import { canSeeFunders } from './roles';

const row = (p: Partial<FunderRow>): FunderRow => ({
  id: 'x',
  name: 'Hope Trust',
  website: null,
  domain: null,
  kind: 'foundation_trust',
  gives: [],
  fit_tags: [],
  regions: [],
  needs: [],
  stage: 'researched',
  declined_reason: null,
  try_again_on: null,
  card: 'kept',
  card_reason: null,
  fit: 1,
  size: 1,
  likelihood: 1,
  score: 1,
  ready: false,
  next_deadline: null,
  report_due: null,
  sources: 1,
  found: null,
  ...p
});

describe('funders register views (FR-26)', () => {
  const rows = [
    row({ id: 'a', next_deadline: '2027-01-10', fit_tags: ['teacher_training'], regions: ['GP'] }),
    row({ id: 'b', next_deadline: '2027-03-01', ready: true, regions: ['national'] }),
    row({ id: 'c', report_due: '2027-01-02', kind: 'corporate_csi', regions: ['WC'] }),
    row({ id: 'd', next_deadline: '2026-12-30', stage: 'declined' })
  ];
  const ids = (r: FunderRow[]) => r.map((x) => x.id);

  it('This month is deadlines in the next 30 days, soonest first', () => {
    expect(ids(sortForView(viewRows(rows, 'month', {}, '2026-12-21'), 'month'))).toEqual([
      'd',
      'a'
    ]);
  });

  it('filters by theme; a national funder counts in every province', () => {
    expect(
      ids(viewRows(rows, 'all', { tag: 'teacher_training', region: 'GP' }, '2026-12-21'))
    ).toEqual(['a']);
    expect(ids(viewRows(rows, 'all', { region: 'GP' }, '2026-12-21'))).toEqual(['a', 'b']);
    expect(ids(viewRows(rows, 'all', { region: 'national' }, '2026-12-21'))).toEqual(['b']);
    expect(ids(viewRows(rows, 'all', { kind: 'corporate_csi' }, '2026-12-21'))).toEqual(['c']);
  });

  it('splits ready now from after registration, and lists reports due', () => {
    expect(ids(viewRows(rows, 'ready', {}, '2026-12-21'))).toEqual(['b']);
    expect(ids(viewRows(rows, 'later', {}, '2026-12-21'))).toEqual(['a', 'c', 'd']);
    expect(ids(viewRows(rows, 'reports', {}, '2026-12-21'))).toEqual(['c']);
  });

  it('the pipeline board has every stage after To check, in order', () => {
    const board = byStage(rows);
    expect(board.map((b) => b.stage)).toEqual([
      'researched',
      'contacted',
      'meeting',
      'proposal_sent',
      'funded',
      'reporting',
      'renewal',
      'declined'
    ]);
    expect(ids(board[0]?.rows ?? [])).toEqual(['a', 'b', 'c']);
    expect(ids(board.at(-1)?.rows ?? [])).toEqual(['d']);
  });
});

describe('funders register forms and export', () => {
  it('reads websites and rand amounts', () => {
    expect(website(' hope.example.org ')).toBe('https://hope.example.org');
    expect(website('http://a.b')).toBe('http://a.b');
    expect(website('  ')).toBe('');
    expect(rand('R 500 000')).toBe('500000');
    expect(rand('lots')).toBe('');
    expect(formatRand(1250000)).toBe('R 1 250 000');
    expect(formatRand(null)).toBe('');
  });

  it('reads the organisation form, keeping only known labels and score parts 1 to 5', () => {
    const f = new FormData();
    f.set('name', ' Hope ');
    f.set('website', 'hope.example.org');
    f.set('kind', 'foundation_trust');
    f.append('gives', 'grants');
    f.append('gives', 'money');
    f.append('regions', 'GP');
    f.append('needs', 'npo');
    f.set('fit_set', '4');
    f.set('size_set', '9');
    f.set('gives_to_similar', 'on');
    expect(organisationFromForm(f)).toMatchObject({
      name: 'Hope',
      website: 'https://hope.example.org',
      gives: ['grants'],
      regions: ['GP'],
      needs: ['npo'],
      fit_set: '4',
      size_set: '',
      likelihood_set: '',
      gives_to_similar: true
    });
  });

  it('exports CSV with labels, quoting and formula escaping', () => {
    const csv = fundersCsv(
      [row({ name: '=HYPERLINK("x")', fit_tags: ['girls_stem'], regions: ['GP'], score: 12 })],
      { girls_stem: 'Girls in STEM' }
    );
    const [head, line] = csv.trim().split('\r\n');
    expect(head?.startsWith('Name,Website,Kind')).toBe(true);
    expect(line).toContain(`"'=HYPERLINK(""x"")"`);
    expect(line).toContain('Girls in STEM');
    expect(line).toContain('Gauteng');
    expect(line).toContain('Private foundation or trust');
  });

  it('works out today in South Africa', () => {
    expect(todaySA(new Date('2026-12-21T23:00:00Z'))).toBe('2026-12-22');
  });

  it('is for the fundraising role and owners', () => {
    expect(canSeeFunders(['fundraising'])).toBe(true);
    expect(canSeeFunders(['owner'])).toBe(true);
    expect(canSeeFunders(['super_admin'])).toBe(true);
    expect(canSeeFunders(['reports', 'content_editor'])).toBe(false);
  });
});
