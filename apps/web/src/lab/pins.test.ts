import { describe, expect, it } from 'vitest';
import { pinFacts, pinRows } from './pins';
import { PROFILES } from './profiles';

const esp = () => {
  const p = PROFILES['esp32'];
  if (p === undefined) throw new Error('no esp32 profile');
  return pinFacts(p);
};

describe('the board in the lab (EL-j2b2)', () => {
  it('marks the screen pins, usable pins, pins to use with care and pins to avoid', () => {
    const facts = esp();
    const of = (name: string) => facts.find((f) => f.name === name);
    expect(of('GPIO25')).toMatchObject({ screen: 'P0', state: 'screen' });
    expect(of('GPIO4')).toMatchObject({ screen: null, reason: null, state: 'ok' });
    expect(of('GPIO0')).toMatchObject({ reason: 'strapping', state: 'caution' });
    expect(of('GPIO6')).toMatchObject({ reason: 'flash', state: 'avoid', abilities: [] });
    expect(of('GPIO34')?.reason).toBe('input_only');
    // Each pin once.
    expect(new Set(facts.map((f) => f.name)).size).toBe(facts.length);
  });

  it('the micro:bit: P0 to P2 on screen, the display and button pins avoided', () => {
    const mb = PROFILES['microbit-v2'];
    if (mb === undefined) throw new Error('no micro:bit profile');
    const facts = pinFacts(mb);
    expect(facts.filter((f) => f.state === 'screen').map((f) => f.screen)).toEqual([
      'P0',
      'P1',
      'P2'
    ]);
    expect(facts.find((f) => f.name === 'P5')).toMatchObject({ reason: 'button', state: 'avoid' });
  });

  it('splits the pins into two rows', () => {
    const [a, b] = pinRows(esp());
    expect(a.length - b.length).toBeLessThanOrEqual(1);
    expect(a.length + b.length).toBe(esp().length);
  });
});
