// The calculation engine (assessment ASM-5a, FR-C1–C3): every band boundary of every pack in the
// repo, task scores, rounding, re-weighting, term and year marks, and exam eligibility.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  examEligible,
  levelKey,
  levelOf,
  roundPercent,
  type SlotResult,
  taskPercent,
  termMark,
  yearMark
} from './calc';
import { defaultScheme, packSchema, slotShares, type Pack, type Scheme } from './pack';

const root = new URL('../../../content/assessment-packs/', import.meta.url);
const packs: Pack[] = ['foundation', 'intermediate', 'senior'].flatMap((phase) =>
  readdirSync(new URL(`${phase}/`, root))
    .filter((f) => f.endsWith('.json'))
    .map((f) =>
      packSchema.parse(JSON.parse(readFileSync(new URL(`${phase}/${f}`, root), 'utf8')) as unknown)
    )
);
const marksPacks = packs.filter((p) => p.kind === 'marks');
const words = JSON.parse(
  readFileSync(new URL('../../../content/i18n/en.json', import.meta.url), 'utf8')
) as Record<string, string>;

const intermediate = marksPacks.find((p) => p.phase === 'intermediate') as Pack;
const scheme = defaultScheme(intermediate) as Scheme;
const marked = (percent: number): SlotResult => ({ status: 'marked', percent });
const all = (s: Scheme, r: SlotResult) => new Map([...slotShares(s).keys()].map((k) => [k, r]));

describe('every band boundary of every pack (FR-C3)', () => {
  it('has marks packs to check', () => {
    expect(marksPacks.length).toBeGreaterThanOrEqual(2);
  });

  for (const pack of marksPacks)
    it(`${pack.phase} ${pack.year}: each code from its first to its last whole percent`, () => {
      for (const l of pack.reporting?.levels ?? []) {
        expect(levelOf(pack, l.min)).toBe(l.level);
        expect(levelOf(pack, l.max)).toBe(l.level);
        if (l.min > 0) {
          // Half up: x.5 below the band belongs to it; anything less does not.
          expect(levelOf(pack, l.min - 0.5)).toBe(l.level);
          expect(levelOf(pack, l.min - 0.51)).toBe(l.level - 1);
        }
        if (l.max < 100) {
          expect(levelOf(pack, l.max + 0.49)).toBe(l.level);
          expect(levelOf(pack, l.max + 0.5)).toBe(l.level + 1);
        }
        expect(words[levelKey(l.level)]).toBeTruthy();
      }
    });

  for (const pack of marksPacks)
    for (const s of pack.schemes)
      it(`${pack.phase} ${pack.year} ${s.id}: full marks give 100, none give 0`, () => {
        expect(yearMark(pack, s, all(s, marked(100))).rounded).toBe(100);
        expect(yearMark(pack, s, all(s, marked(0)))).toMatchObject({ rounded: 0, level: 1 });
        for (const t of s.terms)
          if (t.slots.length > 0)
            expect(termMark(pack, s, t.term, all(s, marked(100))).rounded).toBe(100);
      });

  it('a pack without a reporting scale has no codes', () => {
    const observation = packs.find((p) => p.kind === 'observation') as Pack;
    expect(() => levelOf(observation, 50)).toThrow(/no reporting scale/);
  });
});

describe('task scores', () => {
  it('marks, rubrics and checklists', () => {
    expect(taskPercent({ kind: 'marks', mark: 15, total: 20 })).toBe(75);
    expect(taskPercent({ kind: 'rubric', levels: [4, 3, 2, 3] })).toBe(75);
    expect(taskPercent({ kind: 'rubric', levels: [1, 1] })).toBe(25);
    expect(taskPercent({ kind: 'checklist', seen: [true, false, true, true] })).toBe(75);
  });

  it('refuses a score that can’t be right', () => {
    expect(() => taskPercent({ kind: 'marks', mark: 21, total: 20 })).toThrow();
    expect(() => taskPercent({ kind: 'marks', mark: -1, total: 20 })).toThrow();
    expect(() => taskPercent({ kind: 'marks', mark: 1, total: 0 })).toThrow();
    expect(() => taskPercent({ kind: 'rubric', levels: [5] })).toThrow();
    expect(() => taskPercent({ kind: 'rubric', levels: [] })).toThrow();
    expect(() => taskPercent({ kind: 'checklist', seen: [] })).toThrow();
  });

  it('rounds half up, ignoring floating-point dust', () => {
    expect(roundPercent(29.5)).toBe(30);
    expect(roundPercent(29.49)).toBe(29);
    expect(roundPercent(29.4999999999)).toBe(30);
    expect(roundPercent((100 * 59) / 118)).toBe(50);
    expect(roundPercent((100 * 2) / 3)).toBe(67);
  });
});

describe('term and year marks (FR-C1)', () => {
  const sba = [
    't1-test',
    't1-practical',
    't2-practical',
    't2-exam',
    't3-test',
    't3-practical',
    't4-practical',
    't4-project'
  ];
  const results = (over: Record<string, SlotResult> = {}) =>
    new Map<string, SlotResult>([
      ...sba.map((s): [string, SlotResult] => [s, marked(50)]),
      ['t4-exam', marked(100)],
      ...Object.entries(over)
    ]);

  it('weighs SBA and the examination as the pack says (60 : 40)', () => {
    expect(yearMark(intermediate, scheme, results())).toMatchObject({
      percent: 70,
      rounded: 70,
      level: 6,
      complete: true,
      pending: []
    });
  });

  it('an excused task leaves the SBA share as it is; an excused examination leaves SBA alone', () => {
    // Without t1-test, SBA is still the mean of the other seven: 50.
    expect(
      yearMark(intermediate, scheme, results({ 't1-test': { status: 'excused' } }))
    ).toMatchObject({ percent: 70, excused: ['t1-test'] });
    expect(
      yearMark(intermediate, scheme, results({ 't4-exam': { status: 'excused' } })).percent
    ).toBe(50);
  });

  it('a missing task counts 0 and the learner is not yet eligible for the examination', () => {
    const r = results({ 't3-test': { status: 'missing' } });
    // SBA: 7 × 50 + 0, over 8 = 43.75; year: 0.6 × 43.75 + 40 = 66.25.
    expect(yearMark(intermediate, scheme, r)).toMatchObject({
      percent: 66.25,
      rounded: 66,
      level: 5,
      missing: ['t3-test']
    });
    expect(examEligible(scheme, r)).toBe(false);
    expect(examEligible(scheme, results())).toBe(true);
    // A missing examination is not an SBA task.
    expect(examEligible(scheme, results({ 't4-exam': { status: 'missing' } }))).toBe(true);
  });

  it('a mark to date leaves out what isn’t marked yet and lists it', () => {
    const r = new Map<string, SlotResult>([
      ['t1-test', marked(80)],
      ['t1-practical', marked(60)]
    ]);
    const y = yearMark(intermediate, scheme, r);
    expect(y).toMatchObject({ percent: 70, complete: false });
    expect(y.pending).toContain('t4-exam');
    expect(termMark(intermediate, scheme, 1, r)).toMatchObject({
      percent: 70,
      level: 6,
      complete: true
    });
    expect(termMark(intermediate, scheme, 2, r)).toMatchObject({
      percent: null,
      level: null,
      pending: ['t2-practical', 't2-exam']
    });
  });
});
