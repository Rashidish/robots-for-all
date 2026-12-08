import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import start from '../../../../content/circuits/led-resistor.json';
import { goalMet, goalProblems, goalWords } from './goal';

const ledResistor = start.circuit as Circuit;
const noResistor: Circuit = {
  parts: [
    { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 4.5 } },
    { id: 'led1', kind: 'led', at: { anode: 'd6', cathode: 'd7' }, props: { colour: 'red' } }
  ],
  wires: [
    { id: 'w1', from: '+t3', to: 'a6' },
    { id: 'w2', from: 'a7', to: '-t7' }
  ]
};
// Battery → button → buzzer → back to the battery.
const buttonBuzzer = (buzzerOnRail: boolean): Circuit => ({
  parts: [
    { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 4.5 } },
    { id: 'b1', kind: 'button', at: { a: 'c3', b: 'c5' } },
    { id: 'z1', kind: 'buzzer', at: { '+': 'd5', '-': 'd8' } }
  ],
  wires: [
    { id: 'w1', from: buzzerOnRail ? '+t5' : '+t3', to: buzzerOnRail ? 'a5' : 'a3' },
    { id: 'w2', from: 'a8', to: '-t8' }
  ]
});

describe('lab challenges (electronics lab EL-10)', () => {
  it('accepts good goals and refuses bad ones', () => {
    expect(
      goalProblems([
        { check: 'on', part: 'led' },
        { check: 'max_ma', part: 'led', ma: 20 },
        { check: 'safe' },
        { check: 'only_when_pressed', part: 'buzzer' }
      ])
    ).toEqual([]);
    expect(goalProblems([])).toEqual(['$: 1 to 5 checks']);
    expect(
      goalProblems([
        { check: 'glow' },
        { check: 'on', part: 'battery' },
        { check: 'max_ma', part: 'led', ma: 0, extra: 1 }
      ])
    ).toEqual([
      '$[0].check: must be on, max_ma, safe, only_when_pressed or only_when_light',
      '$[1].part: must be led, buzzer or motor',
      '$[2].extra: is not a field',
      '$[2].ma: must be a number of milliamps from 1 to 500'
    ]);
  });

  it('an LED with a resistor is lit, safe and under 20 mA; without one it burns out', () => {
    const goal = [
      { check: 'on', part: 'led' },
      { check: 'safe' },
      { check: 'max_ma', part: 'led', ma: 20 }
    ] as const;
    expect(goalMet(ledResistor, [...goal])).toEqual([true, true, true]);
    expect(goalMet(noResistor, [...goal])).toEqual([false, false, false]);
    expect(goalMet({ parts: [], wires: [] }, [...goal])).toEqual([false, false, false]);
  });

  it('only when pressed: the buzzer through the button passes, the buzzer on the battery fails', () => {
    const goal = [{ check: 'only_when_pressed', part: 'buzzer' }] as const;
    expect(goalMet(buttonBuzzer(false), [...goal])).toEqual([true]);
    expect(goalMet(buttonBuzzer(true), [...goal])).toEqual([false]);
  });

  it('words come from i18n keys', () => {
    expect(goalWords({ check: 'on', part: 'motor' })).toEqual({ key: 'lab_goal_on_motor' });
    expect(goalWords({ check: 'max_ma', part: 'led', ma: 20 })).toEqual({
      key: 'lab_goal_max_ma',
      part: 'led',
      ma: 20
    });
  });

  it('counts lit parts, takes switches like buttons, and checks light control', () => {
    const twoLeds: Circuit = {
      parts: [
        { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 4.5 } },
        { id: 'r1', kind: 'resistor', at: { a: 'c3', b: 'c6' }, props: { ohms: 220 } },
        { id: 'led1', kind: 'led', at: { anode: 'd6', cathode: 'd7' }, props: { colour: 'red' } },
        { id: 'r2', kind: 'resistor', at: { a: 'c10', b: 'c13' }, props: { ohms: 220 } },
        { id: 'led2', kind: 'led', at: { anode: 'd13', cathode: 'd14' }, props: { colour: 'red' } }
      ],
      wires: [
        { id: 'w1', from: '+t3', to: 'a3' },
        { id: 'w2', from: 'a7', to: '-t7' },
        { id: 'w3', from: '+t10', to: 'a10' },
        { id: 'w4', from: 'a14', to: '-t14' }
      ]
    };
    expect(goalMet(twoLeds, [{ check: 'on', part: 'led', count: 2 }])).toEqual([true]);
    expect(goalMet(ledResistor, [{ check: 'on', part: 'led', count: 2 }])).toEqual([false]);
    expect(goalWords({ check: 'on', part: 'led', count: 2 })).toEqual({
      key: 'lab_goal_count_led',
      count: 2
    });
    expect(goalProblems([{ check: 'on', part: 'led', count: 9 }])).toEqual([
      '$[0].count: must be a whole number from 1 to 5'
    ]);

    // A switch in place of the button.
    const switched = buttonBuzzer(false);
    switched.parts = switched.parts.map((p) =>
      p.kind === 'button' ? { ...p, kind: 'switch' } : p
    );
    expect(goalMet(switched, [{ check: 'only_when_pressed', part: 'buzzer' }])).toEqual([true]);

    // A light sensor in line with the LED: lit in the light, out in the dark.
    const sensed: Circuit = {
      ...ledResistor,
      parts: ledResistor.parts.map((p) =>
        p.kind === 'resistor' ? { id: 'ldr1', kind: 'ldr', at: p.at, props: { level: 0.5 } } : p
      )
    };
    expect(goalMet(sensed, [{ check: 'only_when_light', part: 'led' }])).toEqual([true]);
    expect(goalMet(ledResistor, [{ check: 'only_when_light', part: 'led' }])).toEqual([false]);
  });
});
