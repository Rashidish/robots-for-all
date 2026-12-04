import { describe, expect, it } from 'vitest';
import { canUseGate, readTimes } from './timing';

describe('timing gate lines', () => {
  it('reads whole lines and keeps the unfinished end', () => {
    const a = readTimes('', 'ready\r\ntime:12');
    expect(a).toEqual({ times: [], rest: 'time:12' });
    const b = readTimes(a.rest, '345\r\ntime: 9876\ntime:4');
    expect(b).toEqual({ times: [12345, 9876], rest: 'time:4' });
  });

  it('ignores other lines, zero and runs over an hour', () => {
    expect(readTimes('', 'time:0\ntime:abc\nx:5\ntime:3600001\ntime:1500.6\n').times).toEqual([
      1501
    ]);
  });

  it('drops a runaway line', () => {
    expect(readTimes('', 'x'.repeat(300)).rest).toBe('');
  });

  it('knows when WebUSB is there', () => {
    expect(canUseGate({ usb: {} })).toBe(true);
    expect(canUseGate({})).toBe(false);
    expect(canUseGate(undefined)).toBe(false);
  });
});
