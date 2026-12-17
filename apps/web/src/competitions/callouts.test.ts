import { describe, expect, it } from 'vitest';
import { callout } from './callouts';

const m = (...pairs: [number, number][]) => new Map(pairs);

describe('big screen countdowns (VO-d5)', () => {
  it('says each call once as its time is crossed', () => {
    expect(callout(m([1, 61]), m([1, 60]))).toBe('comp_voice_minute');
    expect(callout(m([1, 60]), m([1, 59]))).toBeNull();
    expect(callout(m([1, 11]), m([1, 10]))).toBe('comp_voice_ten');
    expect(callout(m([1, 4]), m([1, 3]))).toBe('comp_voice_three');
    expect(callout(m([1, 3]), m([1, 2]))).toBe('comp_voice_two');
    expect(callout(m([1, 2]), m([1, 1]))).toBe('comp_voice_one');
    expect(callout(m([1, 1]), m([1, 0]))).toBe('comp_voice_time');
  });

  it('a slow second still says the most urgent call crossed', () => {
    expect(callout(m([1, 12]), m([1, 2]))).toBe('comp_voice_two');
  });

  it('several tables crossing together say it once; quiet on first sight or a new run', () => {
    expect(callout(m([1, 61], [2, 61]), m([1, 60], [2, 60]))).toBe('comp_voice_minute');
    expect(callout(m(), m([1, 5]))).toBeNull();
    expect(callout(m([1, 0]), m([1, 180]))).toBeNull();
  });
});
