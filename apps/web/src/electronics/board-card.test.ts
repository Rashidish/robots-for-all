import { describe, expect, it } from 'vitest';
import { BOARD_CARDS, hasCard } from './board-card';
import { MAP_ORDER } from './maps';

describe('pinout cards', () => {
  it('belong to board maps that exist', () => {
    for (const id of Object.keys(BOARD_CARDS)) expect(MAP_ORDER).toContain(id);
    expect(hasCard('microbit-board')).toBe(true);
    expect(hasCard('robot-body')).toBe(false);
  });
});
