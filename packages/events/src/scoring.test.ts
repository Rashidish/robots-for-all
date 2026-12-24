import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MEDAL_BANDS,
  fieldDraw,
  fieldDrawV2,
  medalBandsSettings,
  goesThrough,
  nextRoundSettings,
  missionSheet,
  DEFAULT_DOCUMENTS,
  closedOut,
  hallRuleSettings,
  projectCode,
  rowLabel,
  tablePlanSettings,
  documentChecklistSettings,
  PROJECT_RUBRIC,
  projectRubricSettings,
  roundTimer,
  rubricPercent,
  type Sheet
} from './blocks';
import { fieldsOf, parseSettings, readFields } from './forms';
import {
  clock,
  drawFor,
  drawField,
  medalBandFor,
  scoreSheet,
  sheetFor,
  sheetMaximum,
  sheetProblems,
  timerShows
} from './scoring';

const sheet: Sheet = {
  category: 'all',
  items: [
    { id: 'piece', label: 'Piece in its zone', points: 10, max: 6 },
    { id: 'parked', label: 'Parked', points: 20, max: 1 }
  ],
  bonuses: [
    {
      id: 'all_pieces',
      label: 'Every piece',
      points: 30,
      all_of: [
        { item: 'piece', at_least: 6 },
        { item: 'parked', at_least: 1 }
      ]
    }
  ],
  penalties: [{ id: 'touch', label: 'Touched', points: 5, max: 3 }],
  floor_zero: true
};

describe('mission score sheet (EV-18)', () => {
  it('totals items, bonuses and penalties from the counts', () => {
    const r = scoreSheet(sheet, { piece: 6, parked: 1, touch: 2 });
    expect(r.problems).toEqual([]);
    expect(r.total).toBe(60 + 20 + 30 - 10);
    expect(r.lines.map((l) => [l.id, l.points])).toEqual([
      ['piece', 60],
      ['parked', 20],
      ['all_pieces', 30],
      ['touch', -10]
    ]);
  });
  it('caps counts at the maximum, says so, and never goes below zero', () => {
    const r = scoreSheet(sheet, { piece: 9, touch: 3 });
    expect(r.lines[0]).toEqual({ id: 'piece', kind: 'item', count: 6, points: 60 });
    expect(r.problems).toEqual(['piece: at most 6']);
    expect(r.lines.find((l) => l.id === 'all_pieces')?.points).toBe(0);
    expect(scoreSheet(sheet, { touch: 3 }).total).toBe(0);
    expect(scoreSheet({ ...sheet, floor_zero: false }, { touch: 3 }).total).toBe(-15);
  });
  it('flags counts that cannot be right', () => {
    expect(scoreSheet(sheet, { piece: -1, parked: 0.5, ghost: 1 }).problems).toEqual([
      'ghost: not on the sheet',
      'piece: a count is a whole number from 0',
      'parked: a count is a whole number from 0'
    ]);
  });
  it('knows the most a round can score', () => {
    expect(sheetMaximum(sheet)).toBe(60 + 20 + 30);
    expect(sheetMaximum({ ...sheet, items: [{ id: 'x', label: 'X', points: 1 }] })).toBeNull();
  });
  it('picks a category’s sheet, else the one for all, and checks them against the categories', () => {
    const junior = { ...sheet, category: 'junior' as const };
    const senior = { ...sheet, category: 'senior' as const };
    expect(sheetFor({ sheets: [sheet] }, 'junior')).toBe(sheet);
    expect(sheetFor({ sheets: [junior, senior] }, 'senior')).toBe(senior);
    expect(sheetFor({ sheets: [junior] }, 'senior')).toBeUndefined();
    expect(sheetProblems({ sheets: [sheet] }, null)).toEqual([]);
    expect(sheetProblems({ sheets: [junior] }, null)).toEqual([
      'mission_sheet: sheets per category need the categories block'
    ]);
    expect(sheetProblems({ sheets: [junior, senior] }, ['junior', 'open'])).toEqual([
      'mission_sheet: no sheet for the open category',
      'mission_sheet: senior is not one of the categories'
    ]);
  });
  it('checks the sheets in the block’s settings', () => {
    expect(parseSettings(missionSheet, { sheets: [sheet] }).ok).toBe(true);
    const twice = parseSettings(missionSheet, {
      sheets: [{ ...sheet, penalties: [{ id: 'piece', label: 'Again', points: 1 }] }]
    });
    expect(twice.ok).toBe(false);
    const ghost = parseSettings(missionSheet, {
      sheets: [
        { ...sheet, bonuses: [{ ...sheet.bonuses[0], all_of: [{ item: 'nope', at_least: 1 }] }] }
      ]
    });
    expect(ghost.ok).toBe(false);
    if (!ghost.ok) expect(ghost.problems.join()).toMatch(/isn’t on the sheet/);
    expect(parseSettings(missionSheet, { sheets: [sheet, sheet] }).ok).toBe(false);
  });
  it('is edited as JSON in the builder, and bad JSON fails the schema', () => {
    expect(fieldsOf(missionSheet)).toEqual([
      { key: 'sheets', kind: 'json', example: missionSheet.examples?.['sheets'] }
    ]);
    expect(parseSettings(missionSheet, { sheets: missionSheet.examples?.['sheets'] }).ok).toBe(
      true
    );
    const read = (text: string) =>
      readFields(
        missionSheet,
        'b2',
        () => text,
        () => []
      );
    expect(read(JSON.stringify([sheet]))).toEqual({ sheets: [sheet] });
    expect(read('[{')).toEqual({ sheets: '[{' });
    expect(parseSettings(missionSheet, read('[{')).ok).toBe(false);
  });
});

describe('field set-up draw (EV-23)', () => {
  const s = {
    positions: 8,
    pieces: [
      { id: 'red', count: 2 },
      { id: 'blue', count: 3 }
    ],
    when: 'each_round' as const,
    mirrored: true
  };
  it('puts each piece at its own position, the same for the same seed and round', () => {
    const d = drawField(s, 42, 1);
    expect(d.a).toHaveLength(5);
    expect(new Set(d.a.map((x) => x.position)).size).toBe(5);
    expect(d.a.every((x) => x.position >= 1 && x.position <= 8)).toBe(true);
    expect(d.a.filter((x) => x.piece === 'red')).toHaveLength(2);
    expect(d.b).toEqual(d.a);
    expect(drawField(s, 42, 1)).toEqual(d);
    const rounds = [1, 2, 3, 4].map((r) => JSON.stringify(drawField(s, 42, r).a));
    expect(new Set(rounds).size).toBeGreaterThan(1);
  });
  it('draws once for the event, or each half its own when not mirrored', () => {
    const once = { ...s, when: 'once' as const };
    expect(drawField(once, 9, 3)).toEqual(drawField(once, 9, 1));
    const halves = [1, 2, 3, 4].map((r) => drawField({ ...s, mirrored: false }, 9, r));
    expect(halves.some((d) => JSON.stringify(d.a) !== JSON.stringify(d.b))).toBe(true);
  });
  it('refuses more pieces than positions', () => {
    const bad = parseSettings(fieldDraw, {
      positions: 4,
      pieces: [{ id: 'red', label: 'Red', count: 5 }],
      when: 'once',
      mirrored: true
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.problems.join()).toMatch(/more pieces than positions/);
  });
});

describe('round timer (EV-17)', () => {
  it('counts down or up and says when the round is over', () => {
    expect(timerShows({ seconds: 150, direction: 'down' }, 10_500)).toEqual({
      seconds: 140,
      over: false
    });
    expect(timerShows({ seconds: 150, direction: 'down' }, 200_000)).toEqual({
      seconds: 0,
      over: true
    });
    expect(timerShows({ seconds: 150, direction: 'up' }, 61_000)).toEqual({
      seconds: 61,
      over: false
    });
    expect(timerShows({ seconds: 150, direction: 'up' }, -5)).toEqual({ seconds: 0, over: false });
    expect(clock(150)).toBe('2:30');
    expect(clock(9)).toBe('0:09');
  });
  it('has a plain form', () => {
    expect(fieldsOf(roundTimer).map((f) => f.kind)).toEqual([
      'number',
      'choice',
      'choice',
      'choice',
      'boolean'
    ]);
  });
});

describe('field draw per category (EV-23, version 2)', () => {
  const draw = {
    positions: 12,
    pieces: [{ id: 'red', count: 4 }],
    when: 'each_round' as const,
    mirrored: true
  };
  it('draws for every team when no category is named', () => {
    expect(drawFor(draw, null)).toBe(draw);
    expect(drawFor({ ...draw, categories: [] }, 'junior')).not.toBeNull();
  });
  it('draws only for the categories named; others keep the fixed layout', () => {
    const senior = { ...draw, categories: ['senior'] };
    expect(drawFor(senior, 'senior')).toBe(senior);
    expect(drawFor(senior, 'junior')).toBeNull();
    expect(drawFor(senior, null)).toBeNull();
    expect(drawFor(null, 'senior')).toBeNull();
  });
  it('version 2 checks its categories', () => {
    const s = { ...draw, pieces: [{ id: 'red', label: 'Red', count: 4 }] };
    expect(fieldDrawV2.settings.safeParse({ ...s, categories: ['senior'] }).success).toBe(true);
    expect(fieldDrawV2.settings.safeParse({ ...s, categories: ['senior', 'senior'] }).success).toBe(
      false
    );
    expect(fieldDrawV2.settings.safeParse(s).success).toBe(false);
  });
});

describe('medal bands (EV-87)', () => {
  it('gives the highest band a mark reaches, or none', () => {
    expect(medalBandFor(DEFAULT_MEDAL_BANDS, 16, 20)).toBe('gold');
    expect(medalBandFor(DEFAULT_MEDAL_BANDS, 15.9, 20)).toBe('silver');
    expect(medalBandFor(DEFAULT_MEDAL_BANDS, 12, 20)).toBe('bronze');
    expect(medalBandFor(DEFAULT_MEDAL_BANDS, 10, 20)).toBe('commended');
    expect(medalBandFor(DEFAULT_MEDAL_BANDS, 9.9, 20)).toBeNull();
    expect(medalBandFor(DEFAULT_MEDAL_BANDS, 5, 0)).toBeNull();
    expect(medalBandFor([{ kind: 'gold', min: 90 }], 17, 20)).toBeNull();
  });

  it('checks the bands: known kinds, once each, each lower than the one before', () => {
    const ok = (bands: unknown) =>
      medalBandsSettings.safeParse({ bands, bands_only: false }).success;
    expect(ok(DEFAULT_MEDAL_BANDS)).toBe(true);
    expect(ok([{ kind: 'gold', min: 75 }])).toBe(true);
    expect(ok([])).toBe(false);
    expect(ok([{ kind: 'platinum', min: 95 }])).toBe(false);
    expect(ok([{ kind: 'gold', min: 0 }])).toBe(false);
    expect(
      ok([
        { kind: 'gold', min: 70 },
        { kind: 'silver', min: 80 }
      ])
    ).toBe(false);
    expect(
      ok([
        { kind: 'gold', min: 80 },
        { kind: 'gold', min: 70 }
      ])
    ).toBe(false);
  });
});

describe('levels that feed the next one (EV-90)', () => {
  it('takes every project at or above the band, or the top N in its category', () => {
    const silver = { by: 'band', band: 'silver' } as const;
    expect(goesThrough(silver, { band: 'gold', place: 4 })).toBe(true);
    expect(goesThrough(silver, { band: 'silver', place: null })).toBe(true);
    expect(goesThrough(silver, { band: 'bronze', place: 1 })).toBe(false);
    expect(goesThrough(silver, { band: null, place: 1 })).toBe(false);
    const top2 = { by: 'top', n: 2 } as const;
    expect(goesThrough(top2, { band: null, place: 2 })).toBe(true);
    expect(goesThrough(top2, { band: 'gold', place: 3 })).toBe(false);
    expect(goesThrough(top2, { band: 'gold', place: null })).toBe(false);
  });

  it('checks the settings', () => {
    const ok = (v: unknown) => nextRoundSettings.safeParse(v).success;
    expect(ok({ by: 'band', band: 'commended', n: 3 })).toBe(true);
    expect(ok({ by: 'top', band: 'gold', n: 20 })).toBe(true);
    expect(ok({ by: 'top', band: 'gold', n: 21 })).toBe(false);
    expect(ok({ by: 'luck', band: 'gold', n: 3 })).toBe(false);
    expect(ok({ by: 'band', band: 'platinum', n: 3 })).toBe(false);
  });
});

describe('the project rubric (EV-88)', () => {
  it('has six criteria in the template, weights adding up to 100', () => {
    expect(PROJECT_RUBRIC).toHaveLength(6);
    expect(PROJECT_RUBRIC.reduce((a, c) => a + c.weight, 0)).toBe(100);
    const criteria = PROJECT_RUBRIC.map((c) => ({
      name: c.key,
      max_points: c.max_points,
      weight: c.weight
    }));
    expect(projectRubricSettings.safeParse({ criteria, mode: 'average' }).success).toBe(true);
    expect(projectRubricSettings.safeParse({ criteria, mode: 'best' }).success).toBe(false);
    expect(
      projectRubricSettings.safeParse({ criteria: [...criteria, criteria[0]], mode: 'average' })
        .success
    ).toBe(false);
  });

  it("weighs the judges' averages as the database does", () => {
    const method = { id: 'm', max_points: 10, weight: 75 };
    const poster = { id: 'p', max_points: 20, weight: 25 };
    const criteria = [method, poster];
    const scores = [
      { m: 8, p: 20 },
      { m: 6, p: 10 }
    ];
    expect(rubricPercent(criteria, scores)).toBe(71.25);
    expect(rubricPercent([method, { ...poster, weight: null }], scores)).toBe(73.33);
    expect(rubricPercent(criteria, [])).toBeNull();
  });
});

describe('the document checklist (EV-89)', () => {
  it('starts with seven documents and checks each once, at most 12', () => {
    expect(DEFAULT_DOCUMENTS).toHaveLength(7);
    const ok = (documents: unknown) => documentChecklistSettings.safeParse({ documents }).success;
    expect(ok(DEFAULT_DOCUMENTS)).toBe(true);
    expect(ok([...DEFAULT_DOCUMENTS, { name: 'Logbook photos', where_needed: false }])).toBe(true);
    expect(
      ok([
        { kind: 'journal', where_needed: false },
        { kind: 'journal', where_needed: true }
      ])
    ).toBe(false);
    expect(ok([{ kind: 'diary', where_needed: false }])).toBe(false);
    expect(ok([{ kind: 'report', name: 'Report', where_needed: false }])).toBe(false);
    expect(
      ok(Array.from({ length: 13 }, (_, i) => ({ name: `Doc ${i}`, where_needed: false })))
    ).toBe(false);
  });
});

describe('the table plan (EV-91)', () => {
  it('names project IDs and rows, and checks halls and rows once each', () => {
    expect(projectCode('ENG', 12)).toBe('ENG-012');
    expect([0, 1, 25, 26, 27].map(rowLabel)).toEqual(['A', 'B', 'Z', 'AA', 'AB']);
    const ok = (halls: unknown) => tablePlanSettings.safeParse({ categories: [], halls }).success;
    expect(ok([{ name: 'Main hall', rows: [{ label: 'A', tables: 10 }] }])).toBe(true);
    expect(
      ok([
        {
          name: 'Main hall',
          rows: [
            { label: 'A', tables: 10 },
            { label: 'A', tables: 2 }
          ]
        }
      ])
    ).toBe(false);
    expect(
      ok([
        { name: 'Hall', rows: [{ label: 'A', tables: 1 }] },
        { name: 'hall', rows: [{ label: 'A', tables: 1 }] }
      ])
    ).toBe(false);
    expect(ok([{ name: 'Hall', rows: [{ label: 'A', tables: 61 }] }])).toBe(false);
  });
});

describe('the judging-hall rule (EV-92)', () => {
  it('keeps judging times within 12 hours and lets learners and judges in', () => {
    const ok = (times: unknown) => hallRuleSettings.safeParse({ times }).success;
    expect(ok([{ from: 540, to: 720 }])).toBe(true);
    expect(ok([{ from: 720, to: 540 }])).toBe(false);
    expect(ok([{ from: 0, to: 800 }])).toBe(false);
    expect(closedOut('team', null)).toBe(false);
    expect(closedOut('staff', ['judge'])).toBe(false);
    expect(closedOut('staff', ['organiser'])).toBe(false);
    expect(closedOut('staff', ['scorekeeper'])).toBe(true);
    expect(closedOut('ticket', null)).toBe(true);
  });
});
