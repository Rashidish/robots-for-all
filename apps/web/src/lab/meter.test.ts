import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { solve } from '../../../../packages/circuit/src/solve';
import { voltsAt } from './meter';

describe('the meter (EL-6)', () => {
  it('reads volts at any hole joined to the circuit, and nothing elsewhere', () => {
    const c: Circuit = {
      parts: [
        { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 3 } },
        { id: 'r1', kind: 'resistor', at: { a: 'a3', b: 'a6' }, props: { ohms: 1000 } },
        { id: 'r2', kind: 'resistor', at: { a: 'b6', b: 'b9' }, props: { ohms: 1000 } }
      ],
      wires: [
        { id: 'w1', from: '+t3', to: 'e3' },
        { id: 'w2', from: 'e9', to: '-t9' }
      ]
    };
    const at = voltsAt(c, solve(c));
    const across = (a: string, b: string) => (at(a) ?? NaN) - (at(b) ?? NaN);
    // The middle of two equal resistors is at half the battery (less its own small drop).
    expect(across('e6', '-t20')).toBeCloseTo(1.5, 2);
    expect(across('+t30', '-t30')).toBeCloseTo((3 * 2000) / 2000.6, 3);
    expect(at('j15')).toBeNull();
  });
});
