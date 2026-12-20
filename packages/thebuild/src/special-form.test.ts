import { describe, expect, it } from 'vitest';
import { SPECIAL_SAMPLE } from './sample';
import { blankSpecial, clock, type LeaderRow, resultsFrom, rowName, teamsFrom } from './special';
import { autoOf, draftSpecial, readSpecialForm, specialEditorPages } from './special-form';

const formOf = (s = SPECIAL_SAMPLE) => {
  const values = new Map<string, string>();
  for (const page of specialEditorPages(s))
    for (const f of page.fields) values.set(f.name, f.value);
  values.set('auto', JSON.stringify(autoOf(s)));
  return (n: string) => values.get(n) ?? null;
};

const row = (p: Partial<LeaderRow>): LeaderRow => ({
  bracket: '4-6',
  place: 1,
  kind: 'team',
  name: 'Sparks',
  organisation: 'Sample Primary',
  time_ms: 6200,
  score: 30,
  ...p
});

describe('the special edition editor (TB-i2b)', () => {
  it('reads back what it shows: four pages, every slot', () => {
    expect(specialEditorPages(SPECIAL_SAMPLE).map((p) => p.title)).toEqual([
      'Page 1 · Cover',
      'Page 2 · The story',
      'Page 3 · The run and results',
      'Page 4 · Back page'
    ]);
    expect(readSpecialForm(formOf())).toEqual({
      ...SPECIAL_SAMPLE,
      event: { ...SPECIAL_SAMPLE.event, competition: null, bracket: null }
    });
  });

  it('keeps the automatic parts out of the typed fields and survives a broken hidden field', () => {
    const names = specialEditorPages(SPECIAL_SAMPLE).flatMap((p) => p.fields.map((f) => f.name));
    expect(names.some((n) => /result|team|record|trail/.test(n))).toBe(false);
    const get = formOf();
    const broken = (n: string) => (n === 'auto' ? '{not json' : get(n));
    const s = readSpecialForm(broken);
    expect(s.run.results).toEqual([]);
    expect(s.back.teams).toEqual([]);
    expect(s.event.competition).toBeNull();
  });

  it('drafts the results, every team and the record from the leaderboard', () => {
    const rows = [
      row({}),
      row({ place: 2, name: 'Gear Heads', organisation: 'Example Club', time_ms: 6740 }),
      // A learner, and a team whose name waits for a moderator: never a nickname (TB-3).
      row({ place: 3, kind: 'learner', name: 'zippy7', time_ms: 7900, score: 25 }),
      row({ place: 4, name: null, organisation: 'Sample High', time_ms: 8400, score: 25 }),
      row({ bracket: 'adults', place: 1, kind: 'adult', name: null, organisation: null })
    ];
    const d = draftSpecial(blankSpecial(), {
      id: 'c1',
      name: 'Rhino Patrol Final',
      date: '2027-02-20',
      world: 'dark-tunnel',
      brackets: ['4-6'],
      rows
    });
    expect(d.event).toEqual({
      name: 'Rhino Patrol Final',
      date: '2027-02-20',
      world: 'dark-tunnel',
      competition: 'c1',
      bracket: '4-6'
    });
    expect(d.run.results.map((r) => [r.rank, r.team, r.where, r.time, r.points])).toEqual([
      [1, 'Sparks', 'Sample Primary', '0:06.2', '30'],
      [2, 'Gear Heads', 'Example Club', '0:06.7', '30'],
      [3, 'Learner from Sample Primary', 'Sample Primary', '0:07.9', '25'],
      [4, 'Learner from Sample High', 'Sample High', '0:08.4', '25']
    ]);
    expect(JSON.stringify(d)).not.toContain('zippy7');
    expect(d.back.teams).toEqual([
      'Sparks',
      'Gear Heads',
      'Learner from Sample Primary',
      'Learner from Sample High'
    ]);
    expect(d.back.record).toBe('Sparks · 0:06.2');
    // The adults' bracket when asked for; typed words stay as they are.
    const adults = draftSpecial(
      { ...blankSpecial(), event: { ...blankSpecial().event, name: 'Our final' } },
      { id: 'c1', name: 'X', date: '2027-02-20', world: null, brackets: ['4-6'], rows },
      'adults'
    );
    expect(adults.event.name).toBe('Our final');
    expect(adults.run.results.map((r) => r.team)).toEqual(['An adult']);
  });

  it('formats times as the leaderboard does and caps the table at twelve rows', () => {
    expect([clock(6200), clock(6249), clock(61000), clock(500)]).toEqual([
      '0:06.2',
      '0:06.2',
      '1:01.0',
      '0:00.5'
    ]);
    const many = Array.from({ length: 15 }, (_, i) => row({ place: i + 1, name: `T${i}` }));
    expect(resultsFrom(many, '4-6')).toHaveLength(12);
    expect(teamsFrom(many, '4-6')).toHaveLength(15);
    expect(rowName(row({ kind: 'learner', organisation: null }))).toBe('A learner');
  });
});
