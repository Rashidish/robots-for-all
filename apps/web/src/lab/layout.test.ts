import { describe, expect, it } from 'vitest';
import { solve } from '../../../../packages/circuit/src/solve';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { boardHoles, fits, holeXY, nextId, placePart, turnPart } from './layout';

const empty: Circuit = { parts: [], wires: [] };

describe('the lab breadboard on a phone (EL-2)', () => {
  it('stands the board upright: rows down, letters across, rails outside', () => {
    expect(boardHoles()).toHaveLength(30 * 14);
    const a1 = holeXY('a1');
    const a2 = holeXY('a2');
    const e1 = holeXY('e1');
    expect(a1 && a2 && a2.y > a1.y && a2.x === a1.x).toBe(true);
    expect(a1 && e1 && e1.x > a1.x && e1.y === a1.y).toBe(true);
    expect((holeXY('-t1')?.x ?? 99) < (a1?.x ?? 0)).toBe(true);
    expect(holeXY('k1')).toBeNull();
    expect(holeXY('mb.P0')).toBeNull();
  });

  it('places a part with one tap: legs in the rows below, same letter', () => {
    expect(placePart('resistor', 'c5', empty)?.at).toEqual({ a: 'c5', b: 'c8' });
    expect(placePart('led', 'g10', empty)?.at).toEqual({ anode: 'g10', cathode: 'g11' });
    expect(placePart('potentiometer', 'a1', empty)?.at).toEqual({ a: 'a1', w: 'a2', b: 'a3' });
    expect(placePart('resistor', 'c29', empty)).toBeNull();
    expect(placePart('led', '+t4', empty)).toBeNull();
  });

  it('places the micro:bit and the motor driver one pin per row (EL-7)', () => {
    expect(placePart('microbit', 'a1', empty)?.at).toEqual({
      '3V': 'a1',
      GND: 'a2',
      P0: 'a3',
      P1: 'a4',
      P2: 'a5'
    });
    expect(placePart('motor-driver', 'j10', empty)?.at).toEqual({
      IN1: 'j10',
      IN2: 'j11',
      VM: 'j12',
      GND: 'j13',
      OUT1: 'j14',
      OUT2: 'j15'
    });
    expect(placePart('motor-driver', 'j26', empty)).toBeNull();
    expect(placePart('microbit', 'a1', empty)?.id).toBe('mb1');
  });

  it('plugs a battery pack into the rails on the tapped side', () => {
    expect(placePart('battery', 'c4', empty)?.at).toEqual({ '+': '+t4', '-': '-t4' });
    expect(placePart('battery', 'h4', empty)?.at).toEqual({ '+': '+b4', '-': '-b4' });
    expect(placePart('battery', '-b9', empty)?.props).toEqual({ volts: 3 });
  });

  it('gives fresh ids and one thing per hole', () => {
    const led = placePart('led', 'a3', empty);
    if (!led) throw new Error('no led');
    const c: Circuit = {
      parts: [led],
      wires: [{ id: nextId('wire', empty), from: 'b3', to: '+t3' }]
    };
    expect(led.id).toBe('led1');
    expect(nextId('led', c)).toBe('led2');
    expect(nextId('wire', c)).toBe('w2');
    const clash = placePart('resistor', 'a4', c);
    expect(clash && fits(clash, c)).toBe(false);
    const ok = placePart('resistor', 'b4', c);
    expect(ok && fits(ok, c)).toBe(true);
  });

  it('turning an LED round swaps its legs, and the solver sees it', () => {
    const bat = placePart('battery', 'a1', empty);
    const r = placePart('resistor', 'a1', empty);
    const led = placePart('led', 'b4', empty);
    if (!bat || !r || !led) throw new Error('not placed');
    const wires = [
      { id: 'w1', from: '+t1', to: 'e1' },
      { id: 'w2', from: 'e5', to: '-t5' }
    ];
    const lit = solve({ parts: [bat, r, led], wires });
    expect(lit.parts['led1']?.amps).toBeCloseTo(1.2 / 235.6, 4);
    const back = solve({ parts: [bat, r, turnPart(led)], wires });
    expect(back.parts['led1']?.level).toBe(0);
    expect(back.problems.map((p) => p.key)).toEqual(['circuit_led_backwards']);
  });
});
