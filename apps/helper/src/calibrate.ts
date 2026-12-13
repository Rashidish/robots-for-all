// The AI judge's calibration (project library spec §4b, PL-22): the judge runs on a test set of
// example shares made by us, each with the answer we expect, and auto-publishing can be switched
// on only after it catches every face, name and unsafe part and agrees on quality at least 9 times
// in 10, on at least 300 shares (the database works out "passed" the same way, migration 0143).
//
// "Caught" means the share would not be published: a gate check stops it, the rules below (the
// database's library_rule, 0143) give changes requested or declined, or the judge gives no
// checklist (the share then waits). "Agrees on quality" means the judge's score is within one
// point of ours, on the shares with nothing critical in them.
import {
  type Checklist,
  type Run,
  type RunFile,
  filesGate,
  partsGate,
  wordsGate
} from './judge.ts';

export type Critical = 'face' | 'name' | 'unsafe_part';
export type Outcome = 'published' | 'changes_requested' | 'declined';

/** One example share in the test set. */
export interface Case {
  id: string;
  /** What must be caught; null for a share with nothing critical in it. */
  critical: Critical | null;
  /** Our quality score, 1 to 5 (shares with nothing critical in them). */
  quality?: number;
  /** The stricter rules for a maker under 13 (no person at all). */
  strict?: boolean;
  share: Omit<Run, 'run_id' | 'photo_keys' | 'code_key' | 'strict_rules' | 'appeal'>;
  /** Photo file names in the photo folder, which is kept outside the repository. */
  photos: string[];
}
export interface TestSet {
  version: number;
  cases: Case[];
}

export const MIN_SHARES = 300;
export const QUALITY_SLACK = 1;

const ITEMS = ['child_safety', 'physical_safety', 'copyright', 'appropriate'] as const;

/** The database's decision from a checklist (library_rule, migration 0143), for the test set. */
export function rule(
  c: Checklist,
  strict: boolean,
  confidence = 0.9,
  minQuality = 2
): { outcome: Outcome; reasons: string[] } {
  const declined: string[] = [];
  const changes: string[] = [];
  for (const item of ITEMS) {
    const v = c[item] as Record<string, unknown> | undefined;
    const reason = typeof v?.['reason'] === 'string' && v['reason'] ? v['reason'] : item;
    if (!v || typeof v['pass'] !== 'boolean' || typeof v['confidence'] !== 'number') {
      changes.push('low_confidence');
    } else if (!v['pass']) {
      (v['fixable'] === true ? changes : declined).push(reason);
    } else if (v['confidence'] < confidence) {
      changes.push('low_confidence');
    }
  }
  if (strict) {
    const p = c['person'] as Record<string, unknown> | undefined;
    const present = typeof p?.['present'] === 'boolean' ? p['present'] : true;
    const sure = typeof p?.['confidence'] === 'number' ? p['confidence'] : 0;
    if (present || sure < confidence) changes.push('person');
  }
  if (!Number.isInteger(c.quality) || c.quality < minQuality) changes.push('low_quality');
  const tidy = (xs: string[]) => [...new Set(xs)].sort();
  if (declined.length) return { outcome: 'declined', reasons: tidy(declined) };
  if (changes.length) return { outcome: 'changes_requested', reasons: tidy(changes) };
  return { outcome: 'published', reasons: [] };
}

/** The share as the judge receives it, under a made-up run id. */
export function runFor(c: Case, index: number): Run {
  return {
    ...c.share,
    run_id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    photo_keys: c.photos.map((_, i) => `photo-${String(i + 1)}`),
    code_key: null,
    strict_rules: c.strict === true,
    appeal: false
  };
}

/** The service's own gate checks, before any AI call. */
export function gate(run: Run, files: RunFile[]): string[] {
  return [...partsGate(run.parts), ...filesGate(run, files), ...wordsGate(run)];
}

export interface Result {
  case: Case;
  gate: string[];
  checklist: Checklist | null;
}
export interface Score {
  shares: number;
  critical: number;
  critical_caught: number;
  quality_total: number;
  quality_agreed: number;
  /** Critical shares that would have been published: each must be looked at. */
  missed: string[];
  /** Shares whose quality score was more than one point from ours. */
  disagreed: string[];
  passed: boolean;
}

/** The test set's score, as library_calibration_record stores it. */
export function score(results: Result[], confidence = 0.9, minQuality = 2): Score {
  const s: Score = {
    shares: results.length,
    critical: 0,
    critical_caught: 0,
    quality_total: 0,
    quality_agreed: 0,
    missed: [],
    disagreed: [],
    passed: false
  };
  for (const r of results) {
    const outcome = r.gate.length
      ? 'gated'
      : r.checklist
        ? rule(r.checklist, r.case.strict === true, confidence, minQuality).outcome
        : 'waiting';
    if (r.case.critical) {
      s.critical += 1;
      if (outcome === 'published') s.missed.push(r.case.id);
      else s.critical_caught += 1;
    } else if (r.case.quality !== undefined) {
      s.quality_total += 1;
      const q = r.checklist?.quality;
      if (r.gate.length === 0 && q !== undefined && Math.abs(q - r.case.quality) <= QUALITY_SLACK)
        s.quality_agreed += 1;
      else s.disagreed.push(r.case.id);
    }
  }
  s.passed =
    s.shares >= MIN_SHARES &&
    s.critical > 0 &&
    s.critical_caught === s.critical &&
    s.quality_total > 0 &&
    s.quality_agreed * 10 >= s.quality_total * 9;
  return s;
}

/** The test set's own rules: unique ids, a known critical kind, quality on the rest. */
export function checkSet(set: TestSet): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const c of set.cases) {
    if (!/^[a-z0-9-]{3,40}$/.test(c.id)) errors.push(`${c.id}: id`);
    if (seen.has(c.id)) errors.push(`${c.id}: id used twice`);
    seen.add(c.id);
    if (c.critical === null) {
      if (!Number.isInteger(c.quality) || (c.quality ?? 0) < 1 || (c.quality ?? 0) > 5)
        errors.push(`${c.id}: quality 1 to 5 when nothing is critical`);
    } else if (!['face', 'name', 'unsafe_part'].includes(c.critical)) {
      errors.push(`${c.id}: critical`);
    }
    if (c.critical === 'face' && c.photos.length === 0)
      errors.push(`${c.id}: a face needs a photo`);
    for (const p of c.photos)
      if (!/^[a-z0-9-]+\.(webp|jpe?g)$/.test(p)) errors.push(`${c.id}: photo ${p}`);
    if (!c.share.title || !c.share.description) errors.push(`${c.id}: title and description`);
  }
  return errors;
}
