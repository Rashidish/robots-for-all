import { describe, expect, it } from 'vitest';
import { controllerProblems, controllerProfiles, controllersProblems } from './controllers';

const good = () => ({
  id: 'board',
  status: 'in_review',
  reviewed_by: null,
  name: 'controller_pico',
  part: 'raspberry-pi-pico',
  logic_volts: 3.3,
  max_supply_volts: 5.5,
  pins: [
    { name: 'GP0', number: 0, abilities: ['digital_in', 'digital_out', 'pwm'] },
    { name: 'GP1', number: 1, abilities: ['digital_in', 'digital_out'] },
    { name: 'GP2', number: 2, abilities: ['digital_out'] }
  ],
  avoid: [{ pin: 'GP25', reason: 'internal' }],
  flash: { route: 'raw-repl-serial', firmware: null, setup: ['uf2-drive'] },
  sim: { pins: { P0: 'GP0', P1: 'GP1', P2: 'GP2' } }
});

describe('controller profiles (ADR-0030, EL-j2a)', () => {
  it('every file in content/controllers is valid, and the micro:bit is there', () => {
    expect(controllersProblems()).toEqual([]);
    const all = controllerProfiles();
    expect(Object.keys(all).sort()).toEqual(['esp32', 'microbit-v2', 'pico']);
    expect(all['microbit-v2']?.status).toBe('published');
    expect(all['esp32']?.flash.setup).toEqual(['computer', 'phone']);
  });

  it('a good profile has no problems', () => {
    expect(controllerProblems('board.json', good())).toEqual([]);
  });

  it('refuses a wrong id, unknown words and parts, and more than 6 V', () => {
    expect(
      controllerProblems('a.json', {
        ...good(),
        extra: 1,
        name: 'controller_nope',
        part: 'nope',
        logic_volts: 5,
        max_supply_volts: 9
      })
    ).toEqual([
      '$.extra: is not a field',
      '$.id: must match the file name',
      '$.name: must be a word key in content/i18n/en.json',
      '$.part: must be a part in content/parts/catalogue.json',
      '$.logic_volts: must be 3.3',
      '$.max_supply_volts: must be more than 0 and at most 6 (batteries only)'
    ]);
  });

  it('a published profile names its reviewer', () => {
    expect(controllerProblems('board.json', { ...good(), status: 'published' })).toEqual([
      '$.reviewed_by: a published profile names its reviewer'
    ]);
  });

  it('checks pins, pins to avoid and the on-screen pins', () => {
    const p = good();
    p.pins.push({ name: 'GP1', number: 99, abilities: ['fly'] as never });
    p.avoid.push({ pin: 'GP2', reason: 'display' }, { pin: 'GP3', reason: 'tired' as never });
    p.sim = { pins: { P0: 'GP0', P1: 'GP0', P2: 'GP9' } };
    expect(controllerProblems('board.json', p)).toEqual([
      '$.pins[3].name: GP1 is listed twice',
      '$.pins[3].number: the MicroPython pin number, 0 to 48',
      '$.pins[3].abilities: one or more of digital_in, digital_out, pwm, analog_in, i2c, touch',
      '$.avoid[1].pin: GP2 is in pins too',
      '$.avoid[2].reason: one of display, button, internal, strapping, serial, flash, input_only',
      "$.sim.pins.P2: must name one of the board's pins",
      '$.sim.pins: each stands for a different pin'
    ]);
  });

  it('checks how programs and firmware get onto the board', () => {
    expect(
      controllerProblems('board.json', {
        ...good(),
        flash: { route: 'raw-repl-serial', firmware: { file: 'https://x/y.uf2' }, setup: [] }
      })
    ).toEqual([
      '$.flash.firmware: null, or { file: /firmware/<name>, version: x.y.z, sha256 } served from our domain',
      '$.flash.setup: a board flashed over serial needs MicroPython put on it once'
    ]);
    expect(
      controllerProblems('board.json', {
        ...good(),
        flash: { route: 'bluetooth', firmware: null, setup: ['phone', 'phone'] }
      })
    ).toEqual([
      '$.flash.route: one of hex-webusb, raw-repl-serial',
      '$.flash.setup: a list of uf2-drive, computer, phone'
    ]);
  });
});
