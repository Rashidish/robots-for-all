import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DAMAGE, damageTopic } from './damage';

describe('damage warnings (board care BC-6)', () => {
  it('link to Electronics topics that exist', () => {
    for (const topic of [...Object.values(DAMAGE), 'look-after-your-board'])
      expect(existsSync(`content/electronics/${topic}/index.md`), topic).toBe(true);
  });
  it('mark shorts and overloads, not mistakes that only stop a circuit working', () => {
    expect(damageTopic('circuit_battery_short', [])).toBe('battery-safety');
    expect(damageTopic('circuit_pin_overload', [])).toBe('motor-driver');
    expect(damageTopic('circuit_led_backwards', [])).toBeNull();
    expect(damageTopic('lab_warn_grounds', [])).toBeNull();
  });
  it('fall back to Look after your board when a topic is not on the site', () => {
    expect(damageTopic('circuit_pin_overload', ['look-after-your-board'])).toBe(
      'look-after-your-board'
    );
  });
});
