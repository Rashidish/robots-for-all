import { describe, expect, it } from 'vitest';
import { checkKey, decodeChecks, digitShown, DIGITS, encodeChecks, passes } from './lesson-checks';

describe('lesson checks (PY-5)', () => {
  it('go into the editor link and come back', () => {
    const checks = [
      { check: 'runs' as const },
      { check: 'goal' as const },
      { check: 'number' as const, min: 1, max: 6 }
    ];
    expect(encodeChecks(checks)).toBe('runs.goal.number-1-6');
    expect(decodeChecks('runs.goal.number-1-6')).toEqual(checks);
    expect(checkKey({ check: 'number', min: 1, max: 6 })).toBe('number-1-6');
  });

  it('leave out what a link should not carry', () => {
    expect(decodeChecks('runs.<script>.number-6-1.number-12-3.goal')).toEqual([
      { check: 'runs' },
      { check: 'goal' }
    ]);
  });

  it('read a digit from the display, and nothing else', () => {
    for (let d = 0; d <= 9; d++) expect(digitShown(DIGITS[d] ?? '')).toBe(d);
    expect(digitShown('#####/#####/#####/#####/#####')).toBeNull();
  });

  it('tick when the micro:bit does the thing', () => {
    const checks = decodeChecks('runs.goal.number-1-6');
    expect(passes(checks, { kind: 'runs', ok: true })).toEqual([{ check: 'runs' }]);
    expect(passes(checks, { kind: 'runs', ok: false })).toEqual([]);
    expect(passes(checks, { kind: 'goal', done: true })).toEqual([{ check: 'goal' }]);
    expect(passes(checks, { kind: 'display', picture: DIGITS[4] ?? '' })).toEqual([
      { check: 'number', min: 1, max: 6 }
    ]);
    expect(passes(checks, { kind: 'display', picture: DIGITS[9] ?? '' })).toEqual([]);
  });
});
