import { describe, expect, it } from 'vitest';
import { MotionWindow, toMicrobit } from './motion';

describe('the phone as a motion sensor (AI-7)', () => {
  it('reads like a micro:bit: lying face up, z is about -1000', () => {
    expect(toMicrobit(0, 0, 9.80665)).toEqual([0, 0, -1000]);
  });

  it('keeps half a second of readings, one every 20 ms', () => {
    const w = new MotionWindow();
    expect(w.add([0, 0, -1000], 0)).toBe(true);
    expect(w.add([0, 0, -1000], 10)).toBe(false);
    for (let t = 20; t < 25 * 20; t += 20) w.add([0, 0, -1000], t);
    expect(w.full).toBe(true);
    expect(w.features()).toEqual([0, 0, -1, 0, 0, 0]);
    w.clear();
    expect(w.features()).toBeNull();
  });

  it('a shake wobbles', () => {
    const w = new MotionWindow();
    for (let i = 0; i < 25; i++) w.add([i % 2 ? 1500 : -1500, 0, -1000], i * 20);
    const f = w.features() ?? [];
    expect(f[3]).toBeGreaterThan(1.4);
    expect(f[5]).toBe(0);
  });
});
