import { describe, expect, it } from 'vitest';
import {
  agreementLine,
  calibrationFromForm,
  matchLine,
  settingsFromForm,
  TASK_TYPES
} from './aiModeration';

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe('AI first moderation in the back office (ASM-8c2)', () => {
  it('reads a calibration run: marking needs an evidence kind, tasks none', () => {
    const base = { task_type: 'practical', prompt: 'mark-1', items: '50', matched: '46' };
    expect(calibrationFromForm(form({ ...base, kind: 'marking', evidence: 'photo' }))).toEqual({
      kind: 'marking',
      type: 'practical',
      evidence: 'photo',
      prompt: 'mark-1',
      items: 50,
      matched: 46,
      note: null
    });
    expect(calibrationFromForm(form({ ...base, kind: 'marking' }))).toEqual({
      problem: 'Marking is calibrated per kind of evidence: choose one.'
    });
    expect(
      calibrationFromForm(form({ ...base, kind: 'task', evidence: 'photo', note: ' Set A ' }))
    ).toMatchObject({ kind: 'task', evidence: null, note: 'Set A' });
    expect(calibrationFromForm(form({ ...base, kind: 'task', matched: '51' }))).toHaveProperty(
      'problem'
    );
    expect(calibrationFromForm(form({ ...base, kind: 'task', prompt: 'Mark 1' }))).toHaveProperty(
      'problem'
    );
    expect(TASK_TYPES).toContain('practical');
  });

  it('reads the settings: empty floor and caps mean none', () => {
    const base = { agreement_window: '50', agreement_min: '20', fallback: 'advisory' };
    expect(settingsFromForm(form({ ...base, agreement_floor: '', school_daily_cap: '' }))).toEqual({
      agreement_floor: null,
      agreement_window: 50,
      agreement_min: 20,
      fallback: 'advisory',
      school_daily_cap: null,
      school_term_cap: null
    });
    expect(
      settingsFromForm(
        form({ ...base, agreement_floor: '82,5', school_daily_cap: '40', school_term_cap: '900' })
      )
    ).toMatchObject({ agreement_floor: 0.825, school_daily_cap: 40, school_term_cap: 900 });
    expect(settingsFromForm(form({ ...base, agreement_floor: '120' }))).toHaveProperty('problem');
    expect(settingsFromForm(form({ ...base, school_term_cap: '0' }))).toHaveProperty('problem');
    expect(settingsFromForm(form({ ...base, fallback: 'maybe' }))).toHaveProperty('problem');
    expect(settingsFromForm(form({ ...base, agreement_window: '5' }))).toHaveProperty('problem');
  });

  it('words the numbers', () => {
    expect(matchLine({ items: 50, matched: 47 })).toBe('47 of 50 (94%)');
    expect(agreementLine({ answered: 0, agreed: 0 })).toBe('No answers yet');
    expect(agreementLine({ answered: 50, agreed: 41 })).toBe('41 of 50 agreed (82%)');
  });
});
