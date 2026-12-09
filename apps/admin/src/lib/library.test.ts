import { describe, expect, it } from 'vitest';
import {
  calibrationLine,
  checklistLines,
  reasonWords,
  reportWords,
  sampleMonth,
  thresholdsFromForm,
  featuredFromForm,
  rewardsFromForm
} from './library';
import { canSeeLibrary } from './roles';

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe('Community projects in the back office (PL-a4)', () => {
  it('owners and moderators only', () => {
    expect(canSeeLibrary(['owner'])).toBe(true);
    expect(canSeeLibrary(['moderator'])).toBe(true);
    expect(canSeeLibrary(['super_admin'])).toBe(true);
    expect(canSeeLibrary(['support', 'reviewer'])).toBe(false);
  });

  it('shows the checklist item by item, and a missing answer as such', () => {
    const lines = checklistLines({
      child_safety: { pass: true, confidence: 0.97 },
      physical_safety: { pass: false, confidence: 0.8, fixable: true, reason: 'adult_help' },
      copyright: { pass: false, confidence: 0.9, fixable: false, reason: 'copied' },
      person: { present: false, confidence: 0.95 }
    });
    expect(lines.map((l) => [l.label, l.result, l.confidence, l.reason])).toEqual([
      ['Child safety', 'pass', '0.97', ''],
      ['Physical safety', 'fail (fixable)', '0.80', 'adult_help'],
      ['Copyright', 'fail', '0.90', 'copied'],
      ['Appropriate', 'no answer', '', ''],
      ['Someone in a photo', 'no one', '0.95', '']
    ]);
    expect(checklistLines(null)).toHaveLength(4);
  });

  it('puts reasons and calibration runs into words', () => {
    expect(reasonWords(['face', 'moderator', 'new_code'])).toBe(
      'a face in a photo, hidden by a moderator, new_code'
    );
    expect(
      calibrationLine({
        run_at: '2026-12-09T10:00:00Z',
        prompt_version: 'judge-1',
        model: 'm',
        shares: 320,
        critical: 120,
        critical_caught: 119,
        quality_total: 200,
        quality_agreed: 185,
        passed: false
      })
    ).toBe('320 shares · critical caught 119/120 (99%) · quality agreed 92%');
  });

  it('checks the maker rewards', () => {
    const good = {
      weights: '1, 2, 3, 4, 5',
      remix_points: '8',
      levels: '3,7,11,16,21',
      level_bonus: '50 100 150 250 400',
      titles: '100, 400, 1000, 2500',
      min_account_days: '7',
      daily_point_reactions: '20'
    };
    expect(rewardsFromForm(form(good))).toEqual({
      weights: [1, 2, 3, 4, 5],
      remixPoints: 8,
      levels: [3, 7, 11, 16, 21],
      levelBonus: [50, 100, 150, 250, 400],
      titles: [100, 400, 1000, 2500],
      minAccountDays: 7,
      dailyPointReactions: 20
    });
    expect(rewardsFromForm(form({ ...good, weights: '1,2,3' }))).toHaveProperty('problem');
    expect(rewardsFromForm(form({ ...good, levels: '3,3,11,16,21' }))).toHaveProperty('problem');
    expect(rewardsFromForm(form({ ...good, titles: '400,100,1000,2500' }))).toHaveProperty(
      'problem'
    );
    expect(rewardsFromForm(form({ ...good, daily_point_reactions: '0' }))).toHaveProperty(
      'problem'
    );
  });

  it('checks the featured shelf settings', () => {
    expect(featuredFromForm(form({ places: '12', no_fee: '4' }))).toEqual({ places: 12, noFee: 4 });
    expect(featuredFromForm(form({ places: '2', no_fee: '0' }))).toHaveProperty('problem');
    expect(featuredFromForm(form({ places: '5', no_fee: '6' }))).toHaveProperty('problem');
    expect(featuredFromForm(form({ places: '5', no_fee: '1.5' }))).toHaveProperty('problem');
  });

  it('checks the thresholds and the sample month', () => {
    expect(thresholdsFromForm(form({ confidence: '0,9', min_quality: '2' }))).toEqual({
      confidence: 0.9,
      minQuality: 2
    });
    expect(thresholdsFromForm(form({ confidence: '0.3', min_quality: '2' }))).toHaveProperty(
      'problem'
    );
    expect(thresholdsFromForm(form({ confidence: '0.9', min_quality: '2.5' }))).toHaveProperty(
      'problem'
    );
    expect(sampleMonth('2026-11')).toBe('2026-11');
    expect(sampleMonth('2026-13', new Date('2026-12-09T00:00:00Z'))).toBe('2026-12');
    expect(sampleMonth(null, new Date('2026-12-09T00:00:00Z'))).toBe('2026-12');
  });
});

describe('reports in the back office (PL-c2)', () => {
  it('says what was reported and how often, most first', () => {
    expect(reportWords({ unsafe: 1, person: 2, zz: 1 })).toBe(
      'a person in a photo ×2, not safe ×1, zz ×1'
    );
    expect(reportWords(null)).toBe('');
  });
});
