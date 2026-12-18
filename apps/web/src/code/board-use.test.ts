import { describe, expect, it } from 'vitest';
import { boardPartsUsed, partNameKey, pinNumber } from './board-use';

describe('the part in use (board care MB-4)', () => {
  it('finds the display, buttons and speaker', () => {
    const code =
      'from microbit import *\nimport music\nwhile True:\n    if button_a.was_pressed():\n        display.show(Image.HAPPY)\n        music.play(music.BA_DING)\n';
    expect(boardPartsUsed(code)).toEqual(['display', 'button_a', 'speaker']);
  });

  it('counts pins, sensors and the radio', () => {
    const code =
      'import radio\nradio.on()\nx = accelerometer.get_x()\nt = temperature()\npin0.write_digital(1)\nif pin_logo.is_touched():\n    pin2.read_analog()\n';
    expect(boardPartsUsed(code)).toEqual([
      'logo',
      'motion',
      'temperature',
      'radio',
      'pin0',
      'pin2'
    ]);
  });

  it('ignores comments and words in strings, and display.off()', () => {
    const code = '# button_b is not used\ndisplay.off()\nprint("pin1 compass.heading()")\n';
    expect(boardPartsUsed(code)).toEqual([]);
  });

  it('counts the light level as the light sensor, not the display', () => {
    expect(boardPartsUsed('v = display.read_light_level()')).toEqual(['light']);
  });

  it('has nothing for no program', () => {
    expect(boardPartsUsed(null)).toEqual([]);
  });

  it('names pins by their marking', () => {
    expect(partNameKey('pin1')).toBe('board_use_pin');
    expect(pinNumber('pin1')).toBe('1');
    expect(partNameKey('speaker')).toBe('board_use_speaker');
    expect(pinNumber('display')).toBeNull();
  });
});
