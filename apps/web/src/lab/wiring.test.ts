import { describe, expect, it } from 'vitest';
import type { Circuit } from '../../../../packages/circuit/src/model';
import { CIRCUITS_KEY, deleteCircuit, loadCircuits, saveCircuit } from './saved';
import { type Shop, wiringSheet } from './wiring';

const shop: Shop = {
  'aa-battery': { name: 'AA battery', zar: [5, 10] },
  'battery-holder-three-aa': { name: 'Holder for 3 AA', zar: [15, 25] },
  'jumper-wire': { name: 'Jumper wire', zar: [1, 2] },
  microbit: { name: 'BBC micro:bit', zar: [400, 500] }
};

const led: Circuit = {
  parts: [
    { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 4.5 } },
    { id: 'r1', kind: 'resistor', at: { a: 'a3', b: 'a6' }, props: { ohms: 220 } },
    { id: 'led1', kind: 'led', at: { anode: 'b6', cathode: 'b7' }, props: { colour: 'red' } }
  ],
  wires: [
    { id: 'w1', from: '+t3', to: 'e3' },
    { id: 'w2', from: 'e7', to: '-t7' }
  ]
};

describe('Print wiring (EL-9)', () => {
  it('numbers the wires, lists the parts and prices the catalogue parts', () => {
    const sheet = wiringSheet(led, shop);
    expect(sheet.wires).toEqual([
      { n: 1, from: '+t3', to: 'e3' },
      { n: 2, from: 'e7', to: '-t7' }
    ]);
    expect(sheet.parts.map((p) => p.holes)).toEqual([
      ['+t1', '-t1'],
      ['a3', 'a6'],
      ['b6', 'b7']
    ]);
    // A 4.5 V pack: three AA cells and a three-cell holder; two jumper wires.
    expect(sheet.shopping).toEqual([
      { part: 'aa-battery', name: 'AA battery', qty: 3, zar: [15, 30] },
      { part: 'battery-holder-three-aa', name: 'Holder for 3 AA', qty: 1, zar: [15, 25] },
      { part: 'jumper-wire', name: 'Jumper wire', qty: 2, zar: [2, 4] }
    ]);
    expect(sheet.total).toEqual([32, 59]);
    // Not in the catalogue yet: listed without a price.
    expect(sheet.unpriced).toEqual([
      { kind: 'resistor', qty: 1 },
      { kind: 'led', qty: 1 }
    ]);
  });

  it('a pack the catalogue has no holder for is still counted in cells', () => {
    const six: Circuit = {
      parts: [{ id: 'b', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 6 } }],
      wires: []
    };
    const sheet = wiringSheet(six, shop);
    expect(sheet.shopping).toEqual([
      { part: 'aa-battery', name: 'AA battery', qty: 4, zar: [20, 40] }
    ]);
    expect(sheet.unpriced).toEqual([{ kind: 'battery', qty: 1 }]);
  });

  it('lists the parts with no price or total while the price list is off (MOD-g4aq)', () => {
    const names: Shop = Object.fromEntries(
      Object.entries(shop).map(([id, s]) => [id, { name: s.name }])
    );
    const sheet = wiringSheet(led, names);
    expect(sheet.priced).toBe(false);
    expect(sheet.shopping.map((s) => [s.part, s.qty, s.zar])).toEqual([
      ['aa-battery', 3, undefined],
      ['battery-holder-three-aa', 1, undefined],
      ['jumper-wire', 2, undefined]
    ]);
    expect(sheet.total).toEqual([0, 0]);
    expect(wiringSheet(led, shop).priced).toBe(true);
  });
});

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data
  };
}

describe('My circuits (EL-9)', () => {
  it('saves by name (the same name replaces), newest first, and deletes', () => {
    const store = memory();
    expect(saveCircuit(store, '  LED  ', led, undefined, 1)?.map((c) => c.name)).toEqual(['LED']);
    saveCircuit(store, 'Buzzer', { parts: [], wires: [] }, 'p1', 2);
    const again = saveCircuit(store, 'LED', led, undefined, 3);
    expect(again?.map((c) => c.name)).toEqual(['LED', 'Buzzer']);
    expect(loadCircuits(store).find((c) => c.name === 'Buzzer')?.program).toBe('p1');
    const id = loadCircuits(store)[0]?.id ?? '';
    expect(deleteCircuit(store, id).map((c) => c.name)).toEqual(['Buzzer']);
    expect(saveCircuit(store, '   ', led, undefined, 4)).toBeNull();
  });

  it('leaves out anything unreadable', () => {
    const store = memory();
    store.data.set(
      CIRCUITS_KEY,
      JSON.stringify([{ id: 'x', name: 'Bad', updated: 1, circuit: 7 }])
    );
    expect(loadCircuits(store)).toEqual([]);
    store.data.set(CIRCUITS_KEY, 'not json');
    expect(loadCircuits(store)).toEqual([]);
  });
});
