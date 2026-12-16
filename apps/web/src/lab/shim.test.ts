import { describe, expect, it } from 'vitest';
import { controllerProfiles } from './controllers';
import { pinMap, refusal, rewrite, shimFile, withShim } from './shim';

const all = controllerProfiles();
const profile = (id: string) => {
  const found = all[id];
  if (!found) throw new Error(`no profile ${id}`);
  return found;
};
const pico = profile('pico');
const esp = profile('esp32');
const microbit = profile('microbit-v2');

describe('the machine shim (ADR-0030 point 3, EL-j2b)', () => {
  it('maps the board pins the screen has to pin0, pin1 and pin2', () => {
    expect(pinMap(pico)).toEqual({ 0: 0, 1: 1, 2: 2 });
    expect(pinMap(esp)).toEqual({ 25: 0, 26: 1, 27: 2 });
    expect(shimFile(esp)).toContain('_PINS = {25: pin0, 26: pin1, 27: pin2}');
  });

  it('points the program at rfa_machine, whichever way it imports machine', () => {
    expect(rewrite('import machine\nimport machine as m\nfrom machine import Pin, PWM\n')).toBe(
      'import rfa_machine as machine\nimport rfa_machine as m\nfrom rfa_machine import Pin, PWM\n'
    );
    expect(rewrite('import machinery\n# import machine\n')).toBe(
      'import machinery\n# import machine\n'
    );
  });

  it('adds the shim for a Pico or ESP32, and leaves a micro:bit program alone', () => {
    const files = { 'main.py': 'from machine import Pin\nPin(0).on()\n' };
    expect(withShim(microbit, files)).toBe(files);
    const shimmed = withShim(pico, files);
    expect(shimmed['main.py']).toBe('from rfa_machine import Pin\nPin(0).on()\n');
    expect(shimmed['rfa_machine.py']).toContain('class Pin:');
  });

  it("refuses what the screen can't stand in for", () => {
    expect(refusal(pico, 'from machine import Pin\nPin(1).on()')).toBeNull();
    expect(refusal(esp, 'import network\n')).toEqual({ reason: 'wifi', module: 'network' });
    expect(refusal(esp, 'import bluetooth\n')).toEqual({
      reason: 'bluetooth',
      module: 'bluetooth'
    });
    expect(refusal(pico, 'import _thread\n')).toEqual({ reason: 'second_core', module: '_thread' });
    expect(refusal(pico, 'import rp2\n')).toEqual({ reason: 'board_module', module: 'rp2' });
    expect(refusal(pico, 'led = Pin(25, Pin.OUT)')).toEqual({ reason: 'pin', pin: '25' });
    expect(refusal(pico, 'led = Pin("LED", Pin.OUT)')).toEqual({ reason: 'pin', pin: 'LED' });
    expect(refusal(esp, 'adc = ADC(Pin(34))')).toEqual({ reason: 'pin', pin: '34' });
    expect(refusal({ ...pico, sim: null }, '')).toEqual({ reason: 'no_sim' });
  });
});
