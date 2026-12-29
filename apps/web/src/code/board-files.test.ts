// What goes to a real Pico or ESP32 (NG-g2b4b): a level's program unchanged, with the board's
// rfa_robot.py and a microbit.py of sleep and running_time; anything only the micro:bit has is named.
import { describe, expect, it } from 'vitest';
import { boardFiles } from './board-files';
import { BOARD_PROFILES } from './robot';

const pico = BOARD_PROFILES['pico'] ?? null;
const LEVEL =
  'from microbit import *\nimport rfa_robot\n\nrfa_robot.motor("left", 100)\nsleep(1500)\nrfa_robot.stop()\n';

describe('boardFiles (NG-g2b4b)', () => {
  it('sends a level program as typed, with rfa_robot.py for the board and microbit.py', () => {
    const out = boardFiles(LEVEL, pico);
    expect('files' in out).toBe(true);
    if (!('files' in out)) return;
    expect(Object.keys(out.files).sort()).toEqual(['main.py', 'microbit.py', 'rfa_robot.py']);
    expect(out.files['main.py']).toBe(LEVEL);
    expect(out.files['rfa_robot.py']).toContain('from machine import Pin, PWM');
    expect(out.files['rfa_robot.py']).toContain('Board: l9110s-pico');
    expect(out.files['microbit.py']).toContain('time.sleep_ms');
  });

  it('there is a robot profile for both boards', () => {
    expect(BOARD_PROFILES['pico']?.controller).toBe('pico');
    expect(BOARD_PROFILES['esp32']?.controller).toBe('esp32');
  });

  it('sends a program of the board’s own modules as it is', () => {
    const code = 'from machine import Pin\nPin(15, Pin.OUT).value(1)\n';
    expect(boardFiles(code, pico)).toEqual({ files: { 'main.py': code } });
  });

  it('names what only the micro:bit has', () => {
    expect(boardFiles('from microbit import *\ndisplay.show(3)\n', pico)).toEqual({
      needs: 'display'
    });
    expect(
      boardFiles('from microbit import *\nif button_a.is_pressed():\n    pass\n', pico)
    ).toEqual({
      needs: 'button_a'
    });
    expect(boardFiles('from microbit import sleep, display\n', pico)).toEqual({ needs: 'display' });
    expect(boardFiles('import microbit\nmicrobit.display.clear()\n', pico)).toEqual({
      needs: 'display'
    });
    expect(boardFiles('import radio\n', pico)).toEqual({ needs: 'radio' });
    expect(boardFiles(LEVEL, null)).toEqual({ needs: 'rfa_robot' });
    expect(boardFiles('import game\n', pico, ['game'])).toEqual({ needs: 'game' });
  });

  it('a word in a comment or a string doesn’t count', () => {
    const code = 'from microbit import *\n# show it on the display\nprint("button_a")\nsleep(10)\n';
    expect('files' in boardFiles(code, pico)).toBe(true);
  });
});
