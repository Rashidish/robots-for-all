import { describe, expect, it } from 'vitest';
import { BOARD_CARDS, hasCard, profileCardPins } from './board-card';
import { MAP_ORDER } from './maps';

describe('pinout cards', () => {
  it('belong to board maps that exist', () => {
    for (const id of Object.keys(BOARD_CARDS)) expect(MAP_ORDER).toContain(id);
    expect(hasCard('microbit-board')).toBe(true);
    expect(hasCard('robot-body')).toBe(false);
  });
});

describe('pinout cards from controller profiles (MB-7)', () => {
  const profile = {
    id: 'esp32',
    pins: [
      { name: 'GPIO0', abilities: ['digital_in', 'i2c'] },
      { name: 'GPIO4', abilities: ['digital_out'] },
      { name: 'GPIO34', abilities: ['digital_in'] }
    ],
    avoid: [
      { pin: 'GPIO0', reason: 'strapping' },
      { pin: 'GPIO34', reason: 'flash' }
    ]
  };
  it('lists every pin with what it can do and why to leave it', () => {
    const pins = profileCardPins(profile, ['strapping', 'input_only']);
    expect(pins.map((p) => p.name)).toEqual(['GPIO0', 'GPIO4', 'GPIO34']);
    expect(pins[0]).toEqual({
      name: 'GPIO0',
      can: ['lab_board_can_digital_in', 'lab_board_can_ic'],
      why: 'lab_board_why_strapping',
      caution: true
    });
    expect(pins[1]?.why).toBeNull();
    expect(pins[2]).toMatchObject({ why: 'lab_board_why_flash', caution: false });
  });
});
