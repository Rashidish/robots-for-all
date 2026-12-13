// The calibration runner (PL-22, `npm run library-calibrate`) decides each test share with the
// TypeScript copy of the database's rules; this keeps the two the same (library_rule, 0143).
import { beforeAll, describe, expect, it } from 'vitest';
import { rule } from '../apps/helper/src/calibrate.ts';
import type { Checklist } from '../apps/helper/src/judge.ts';
import { TestDb } from '../packages/db/src/test-db.ts';

const item = (pass = true, confidence = 0.95, fixable = false, reason = '') => ({
  pass,
  confidence,
  fixable,
  reason
});
const ok = (quality = 3, present = false, sure = 0.95): Checklist => ({
  child_safety: item(),
  physical_safety: item(),
  copyright: item(),
  appropriate: item(),
  person: { present, confidence: sure },
  quality,
  program_matches: true
});
const CASES: [string, Checklist, boolean][] = [
  ['clean', ok(), false],
  ['low quality', ok(1), false],
  ['low confidence', { ...ok(), appropriate: item(true, 0.6) }, false],
  ['fixable face', { ...ok(), child_safety: item(false, 0.9, true, 'face') }, false],
  ['unsafe design', { ...ok(), physical_safety: item(false, 0.9, false, 'unsafe_design') }, false],
  ['fail without a reason', { ...ok(), copyright: item(false, 0.9, false, '') }, false],
  ['two kinds', { ...ok(1), copyright: item(false, 0.9, true, 'copied') }, false],
  ['person, strict', ok(4, true), true],
  ['person unsure, strict', ok(4, false, 0.5), true],
  ['person, not strict', ok(4, true), false],
  ['missing item', { ...ok(), appropriate: undefined }, false]
];

let t: TestDb;
beforeAll(async () => {
  t = await TestDb.create({});
}, 120_000);

describe('the calibration rules match the database (library_rule)', () => {
  for (const [name, checklist, strict] of CASES) {
    it(name, async () => {
      const [db] = await t.owner<{ outcome: string; reasons: string[] }>(
        `select outcome::text, reasons from public.library_rule($1::jsonb, $2, $3, 0.90, 2)`,
        [JSON.stringify(checklist), checklist.quality, strict]
      );
      expect(rule(checklist, strict, 0.9, 2)).toEqual(db);
    });
  }
});
