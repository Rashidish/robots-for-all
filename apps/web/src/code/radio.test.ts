import { describe, expect, it } from 'vitest';
import { delivers, packetFrom, RADIO_OFF, radioFrom } from './radio';

describe('radio relay (sim-radio spec SR-3)', () => {
  it('delivers only when both radios are on and the groups match', () => {
    const on1 = { enabled: true, group: 1 };
    expect(delivers(on1, { enabled: true, group: 1 })).toBe(true);
    expect(delivers(on1, { enabled: true, group: 2 })).toBe(false);
    expect(delivers(on1, RADIO_OFF)).toBe(false);
    expect(delivers({ enabled: false, group: 1 }, on1)).toBe(false);
  });

  it('reads the radio state from the simulator’s ready and state_change messages', () => {
    expect(
      radioFrom({ kind: 'ready', state: { radio: { type: 'radio', enabled: false, group: 0 } } })
    ).toEqual(RADIO_OFF);
    expect(
      radioFrom({ kind: 'state_change', change: { radio: { enabled: true, group: 7 } } })
    ).toEqual({
      enabled: true,
      group: 7
    });
    expect(radioFrom({ kind: 'state_change', change: { pin0: {} } })).toBeNull();
    expect(radioFrom({ kind: 'serial_output', data: 'x' })).toBeNull();
  });

  it('takes number, string and name-value packets as bytes, and nothing else', () => {
    // MicroPython's radio sends every kind as bytes; the simulator passes them through.
    for (const bytes of [
      new Uint8Array([1, 0, 1, 5]),
      new TextEncoder().encode('\x01\x00\x01hello'),
      new TextEncoder().encode('\x01\x00\x01temp=21')
    ]) {
      expect(packetFrom({ kind: 'radio_output', data: bytes })).toEqual(bytes);
    }
    expect(packetFrom({ kind: 'radio_output', data: 'hello' })).toBeNull();
    expect(packetFrom({ kind: 'radio_output', data: new Uint8Array(300) })).toBeNull();
    expect(packetFrom({ kind: 'ready' })).toBeNull();
  });
});
