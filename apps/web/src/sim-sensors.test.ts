import { describe, expect, it } from 'vitest';
import { clampTo, sensorsFrom, tiltValues } from './sim-sensors';

describe('sensorsFrom', () => {
  it('keeps the sensors we have controls for, in our order', () => {
    const state = {
      temperature: { id: 'temperature', type: 'range', min: -5, max: 50, value: 21 },
      buttonA: { id: 'buttonA', type: 'range', min: 0, max: 1, value: 0 },
      lightLevel: { id: 'lightLevel', type: 'range', min: 0, max: 255, value: 127 },
      gesture: { id: 'gesture', type: 'enum', choices: ['none'], value: 'none' }
    };
    expect(sensorsFrom(state).map((s) => s.id)).toEqual(['lightLevel', 'temperature']);
  });

  it('gives nothing for a broken message', () => {
    expect(sensorsFrom(null)).toEqual([]);
    expect(sensorsFrom({ lightLevel: 'bright' })).toEqual([]);
  });
});

describe('tiltValues', () => {
  it('reads like a micro:bit lying face up when the phone is flat', () => {
    expect(tiltValues(0, 0)).toEqual({
      accelerometerX: 0,
      accelerometerY: 0,
      accelerometerZ: -1024
    });
  });

  it('tips left and right with gamma and forward and back with beta', () => {
    expect(tiltValues(0, 90).accelerometerX).toBe(1024);
    expect(tiltValues(0, -30).accelerometerX).toBe(-512);
    expect(tiltValues(30, 0).accelerometerY).toBe(512);
    expect(tiltValues(90, 0).accelerometerZ).toBe(0);
  });
});

describe('clampTo', () => {
  it('keeps a value inside the sensor', () => {
    const s = { id: 'accelerometerX', type: 'range' as const, min: -1024, max: 1024, value: 0 };
    expect(clampTo(s, 2000)).toBe(1024);
    expect(clampTo(s, -2000)).toBe(-1024);
    expect(clampTo(s, 5)).toBe(5);
  });
});
