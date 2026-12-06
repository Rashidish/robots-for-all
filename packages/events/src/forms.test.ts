import { describe, expect, it } from 'vitest';
import { LIBRARY, matchPlay, registration, rubric, simulatorEntries } from './blocks';
import { fieldsOf, parseSettings, readFields } from './forms';

const form = (entries: [string, string][]) => ({
  get: (n: string) => entries.find(([k]) => k === n)?.[1] ?? null,
  getAll: (n: string) => entries.filter(([k]) => k === n).map(([, v]) => v)
});

describe('forms from block schemas (EV-3)', () => {
  it('has a form for every block in the library', () => {
    for (const b of LIBRARY) expect(() => fieldsOf(b)).not.toThrow();
  });
  it('describes each kind of setting', () => {
    expect(fieldsOf(registration)).toEqual([
      { key: 'team_min', kind: 'number', min: 1, max: 4 },
      { key: 'team_max', kind: 'number', min: 1, max: 4 },
      {
        key: 'brackets',
        kind: 'multi',
        options: ['R-3', '4-6', '7-9', 'adults', 'teachers', 'no_fee']
      },
      { key: 'entry', kind: 'choice', options: ['own', 'invited', 'open'] }
    ]);
    expect(fieldsOf(simulatorEntries)[2]).toEqual({ key: 'rerun', kind: 'fixed', value: true });
    expect(fieldsOf(rubric)[0]).toEqual({
      key: 'criteria',
      kind: 'rows',
      options: ['works', 'design', 'explain', 'teamwork'],
      columns: [{ key: 'max', min: 1, max: 10 }]
    });
  });
  it('reads a posted form back and checks it', () => {
    const f = form([
      ['b0.team_min', '2'],
      ['b0.team_max', '3'],
      ['b0.brackets', '7-9'],
      ['b0.brackets', '4-6'],
      ['b0.entry', 'open']
    ]);
    const s = readFields(registration, 'b0', f.get, f.getAll);
    expect(s).toEqual({ team_min: 2, team_max: 3, brackets: ['7-9', '4-6'], entry: 'open' });
    expect(parseSettings(registration, s).ok).toBe(true);
    const bad = parseSettings(registration, { ...s, team_min: 4, team_max: 1 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.problems.join()).toMatch(/registration.team_min: team_min is more/);
  });
  it('reads rows and booleans', () => {
    const f = form([
      ['b1.criteria.works', 'on'],
      ['b1.criteria.works.max', '6'],
      ['b1.criteria.explain', 'on'],
      ['b1.criteria.explain.max', '4'],
      ['b1.criteria.design.max', '9'],
      ['b1.spread_flag', '3']
    ]);
    expect(readFields(rubric, 'b1', f.get, f.getAll)).toEqual({
      criteria: [
        { id: 'works', max: 6 },
        { id: 'explain', max: 4 }
      ],
      spread_flag: 3
    });
    const m = readFields(matchPlay, 'b2', form([['b2.third_place', 'on']]).get, () => []);
    expect(m['third_place']).toBe(true);
    expect(Number.isNaN(m['groups'])).toBe(true);
    expect(parseSettings(matchPlay, m).ok).toBe(false);
  });
});
