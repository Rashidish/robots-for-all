import { describe, expect, it } from 'vitest';
import type { CallRecord } from '../../sim/src/index';
import { changingCalls, compareCalls } from './compare';

const c = (step: number, call: CallRecord['call'] = 'motor_left', value = 100): CallRecord => ({
  step,
  call,
  value
});

describe('compareCalls (CP-5a)', () => {
  it('matches the same calls in the same order within 100 ms', () => {
    const recorded = [c(0), c(0, 'motor_right'), c(50, 'stop', 0)];
    expect(compareCalls(recorded, [c(0), c(4, 'motor_right'), c(45, 'stop', 0)])).toEqual({
      result: 'match',
      calls: 3
    });
  });

  it('allows 5% of the call’s time once that is more than 100 ms', () => {
    // At 60 s, 5% is 3 s (150 steps).
    expect(compareCalls([c(3000)], [c(3150)]).result).toBe('match');
    expect(compareCalls([c(3000)], [c(3151)])).toMatchObject({ result: 'mismatch', why: 'time' });
    // At 1 s the floor of 100 ms (5 steps) holds.
    expect(compareCalls([c(50)], [c(55)]).result).toBe('match');
    expect(compareCalls([c(50)], [c(56)]).result).toBe('mismatch');
  });

  it('names the first difference: another call, a value, a missing or an extra call', () => {
    expect(compareCalls([c(0), c(10, 'stop', 0)], [c(0), c(10, 'pen', 1)])).toMatchObject({
      at: 1,
      why: 'call'
    });
    expect(compareCalls([c(0, 'motor_left', 100)], [c(0, 'motor_left', 50)])).toMatchObject({
      at: 0,
      why: 'call'
    });
    const stop = c(10, 'stop', 0);
    expect(compareCalls([c(0), stop], [c(0)])).toMatchObject({
      at: 1,
      why: 'missing',
      rerun: null
    });
    expect(compareCalls([c(0)], [c(0), stop])).toMatchObject({
      at: 1,
      why: 'extra',
      recorded: null
    });
  });

  it('counts only calls that change the robot, so a polling loop’s repeats don’t matter', () => {
    const loop = (every: number, until: number) =>
      Array.from({ length: Math.floor(until / every) }, (_, i) => c(i * every, 'stop', 0));
    const phone = [...loop(6.3, 64), c(64), c(70), c(78), c(277, 'stop', 0)];
    const rerun = [...loop(6, 66), c(66), c(72), c(282, 'stop', 0)];
    expect(compareCalls(phone, rerun)).toEqual({ result: 'match', calls: 2 });
    expect(changingCalls([c(0, 'pen', 0), c(1, 'pen', 1), c(2, 'pen', 1)])).toEqual([
      c(1, 'pen', 1)
    ]);
    expect(changingCalls([c(0, 'motor_right', 0), c(1, 'stop', 0)])).toEqual([]);
  });

  it('takes its tolerance from the competition’s settings', () => {
    expect(compareCalls([c(50)], [c(60)], { share: 0, ms: 200 }).result).toBe('match');
  });
});
