import { describe, expect, it } from 'vitest';
import { pinBusy, pinFact, sharersInUse } from './pin-facts';

describe('shared pins (board care MB-5)', () => {
  it('keeps the display and sensors busy when there is no program', () => {
    const busy = sharersInUse(null);
    expect(pinBusy('P3', busy)).toBe(true);
    expect(pinBusy('P19', busy)).toBe(true);
    expect(pinBusy('P5', busy)).toBe(false);
    expect(pinBusy('P0', busy)).toBe(false);
    expect(pinBusy('P8', busy)).toBe(false);
  });

  it('frees the display pins once the program switches the display off', () => {
    const busy = sharersInUse('from microbit import *\ndisplay.off()\n');
    expect(pinBusy('P3', busy)).toBe(false);
    expect(pinBusy('P10', busy)).toBe(false);
    expect(pinBusy('P20', busy)).toBe(true);
  });

  it('marks a button pin busy when the program reads the button', () => {
    const busy = sharersInUse('if button_a.was_pressed():\n    display.scroll("A")\n');
    expect(pinBusy('P5', busy)).toBe(true);
    expect(pinBusy('P11', busy)).toBe(false);
    expect(pinBusy('P11', sharersInUse('button_b.is_pressed()'))).toBe(true);
  });

  it('still says what a pin can do', () => {
    expect(pinFact('P0', (k) => k)).toContain('lab_pin_digital');
    expect(pinFact('P5', (k) => k)).toContain('lab_pin_shared_button_a');
  });
});
