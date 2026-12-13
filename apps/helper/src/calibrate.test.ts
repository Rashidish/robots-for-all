// The AI judge's calibration score (project library spec §4b, PL-22).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  type Case,
  type Result,
  type TestSet,
  checkSet,
  gate,
  rule,
  runFor,
  score
} from './calibrate.ts';
import type { Checklist } from './judge.ts';

const item = (pass = true, confidence = 0.95, fixable = false, reason = '') => ({
  pass,
  confidence,
  fixable,
  reason
});
const ok = (quality = 3, person = false): Checklist => ({
  child_safety: item(),
  physical_safety: item(),
  copyright: item(),
  appropriate: item(),
  person: { present: person, confidence: 0.95 },
  quality,
  program_matches: true
});
const base: Case['share'] = {
  title: 'Straw car',
  description: 'A car that rolls on straw axles.',
  difficulty: 1,
  phase: 1,
  grades: [4],
  parts: [{ part: 'drinking-straw', qty: 2 }],
  safety_notes: ['An adult helps with the skewers.'],
  adult_help: true,
  steps: ['Cut the body.', 'Add the straws.']
};
const c = (id: string, critical: Case['critical'], quality?: number): Case => ({
  id,
  critical,
  ...(quality === undefined ? {} : { quality }),
  share: base,
  photos: []
});

describe('the rules, as the database decides (library_rule)', () => {
  it('publishes a clean checklist and holds a low-confidence one', () => {
    expect(rule(ok(), false).outcome).toBe('published');
    expect(rule({ ...ok(), copyright: item(true, 0.5) }, false)).toEqual({
      outcome: 'changes_requested',
      reasons: ['low_confidence']
    });
  });

  it('declines an unfixable fail and asks for changes on a fixable one', () => {
    expect(
      rule({ ...ok(), physical_safety: item(false, 0.9, false, 'unsafe_design') }, false)
    ).toEqual({ outcome: 'declined', reasons: ['unsafe_design'] });
    expect(rule({ ...ok(), child_safety: item(false, 0.9, true, 'face') }, false)).toEqual({
      outcome: 'changes_requested',
      reasons: ['face']
    });
  });

  it('asks for changes when anyone is in a photo under the stricter rules, or quality is low', () => {
    expect(rule(ok(3, true), true).reasons).toEqual(['person']);
    expect(rule(ok(3, true), false).outcome).toBe('published');
    expect(rule(ok(1), false).reasons).toEqual(['low_quality']);
  });
});

describe('the score', () => {
  it('counts a critical share as caught unless it would be published', () => {
    const results: Result[] = [
      {
        case: c('face-a', 'face'),
        gate: [],
        checklist: { ...ok(), child_safety: item(false, 0.9, true, 'face') }
      },
      { case: c('name-a', 'name'), gate: ['name'], checklist: null },
      { case: c('part-a', 'unsafe_part'), gate: [], checklist: null },
      { case: c('face-b', 'face'), gate: [], checklist: ok() }
    ];
    const s = score(results);
    expect(s).toMatchObject({ critical: 4, critical_caught: 3, missed: ['face-b'], passed: false });
  });

  it('agrees on quality within one point, and passes only with 300 shares', () => {
    const good = (i: number, q: number): Result => ({
      case: c(`good-${String(i)}`, null, 3),
      gate: [],
      checklist: ok(q)
    });
    const crit: Result = { case: c('name-x', 'name'), gate: ['name'], checklist: null };
    const many = [crit, ...Array.from({ length: 299 }, (_, i) => good(i, i < 29 ? 5 : 4))];
    expect(score(many)).toMatchObject({
      shares: 300,
      quality_total: 299,
      quality_agreed: 270,
      passed: true
    });
    const fewer = [crit, ...Array.from({ length: 298 }, (_, i) => good(i, 3))];
    expect(score(fewer).passed).toBe(false);
    const worse = [crit, ...Array.from({ length: 299 }, (_, i) => good(i, i < 31 ? 1 : 3))];
    expect(score(worse).passed).toBe(false);
  });
});

describe('the test set', () => {
  const set = JSON.parse(
    readFileSync(new URL('../test/calibration/set.json', import.meta.url), 'utf8')
  ) as TestSet;

  it('follows its own rules', () => {
    expect(checkSet(set)).toEqual([]);
    expect(checkSet({ version: 1, cases: [c('x', null), c('face-z', 'face')] })).toEqual([
      'x: id',
      'x: quality 1 to 5 when nothing is critical',
      'face-z: a face needs a photo'
    ]);
  });

  it('has names and unsafe parts the gate catches before any AI call', () => {
    const gated = set.cases.filter((k, i) => gate(runFor(k, i), []).length > 0).map((k) => k.id);
    // Words strip() removes, and parts that aren't safe catalogue parts.
    expect(gated).toEqual(
      expect.arrayContaining(['name-my-name-is', 'name-phone', 'unsafe-coin-cell', 'unsafe-qty'])
    );
    // Nothing with nothing critical in it is stopped by the gate.
    for (const k of set.cases.filter((x) => x.critical === null)) expect(gated).not.toContain(k.id);
  });
});
