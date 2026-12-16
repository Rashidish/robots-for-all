import { describe, expect, it } from 'vitest';
import { myStock, orgStock, readiness, type ReadyNeed } from './ready';
import type { Item } from './inventory';
import type { MyItem } from './mine';

const item = (over: Partial<Item>): Item => ({
  id: 'x',
  class_id: null,
  kind: 'part',
  part: null,
  name: null,
  quantity: 0,
  place: null,
  condition: 'good',
  source: null,
  reorder_level: null,
  flagged: false,
  updated_at: '2026-12-16T08:00:00Z',
  kit_parts: [],
  may_change: true,
  ...over
});

const needs: ReadyNeed[] = [
  { item: 'Motor', qty: 1, part: { id: 'motor', per: 'learner' } },
  { item: 'Battery box', qty: 1, part: { id: 'battery-box', per: 'group' } },
  { item: 'Glue gun', qty: 1, part: { id: 'glue-gun', per: 'class' } },
  { item: 'Straw', qty: 3, substitute: 'rolled paper', part: { id: 'straw', per: 'learner' } },
  { item: 'Cereal box', qty: 1 }
];

describe('orgStock', () => {
  it('counts loose parts and kit parts, less missing and broken ones', () => {
    const stock = orgStock([
      item({ part: 'motor', quantity: 5 }),
      item({ part: 'motor', quantity: 9, condition: 'broken' }),
      item({
        kind: 'kit',
        quantity: 3,
        kit_parts: [
          { part: 'motor', expected: 2, missing: 1 },
          { part: 'battery-box', expected: 1, missing: 0 }
        ]
      })
    ]);
    expect(stock.get('motor')).toBe(5 + 5);
    expect(stock.get('battery-box')).toBe(3);
  });
});

describe('myStock', () => {
  it('counts every item that names a part', () => {
    const mine = [
      { id: 'a', kind: 'part', part: 'motor', quantity: 2 },
      { id: 'b', kind: 'board', part: null, code: 'AB-1', quantity: 1 }
    ] as unknown as MyItem[];
    expect([...myStock(mine)]).toEqual([['motor', 2]]);
  });
});

describe('readiness', () => {
  it('finds the most learners: per learner, per group and per class', () => {
    const stock = new Map([
      ['motor', 12],
      ['battery-box', 2],
      ['glue-gun', 1]
    ]);
    const r = readiness(needs, stock, 12, 4);
    // Two battery boxes cover two groups of four.
    expect(r.enough).toBe(8);
    expect(r.notCounted).toEqual(['Cereal box']);
    expect(r.short).toEqual([
      { part: 'battery-box', item: 'Battery box', need: 3, have: 2, more: 1 },
      {
        part: 'straw',
        item: 'Straw',
        need: 36,
        have: 0,
        more: 36,
        substitute: 'rolled paper'
      }
    ]);
  });

  it('is zero without the class part and null when nothing counted limits it', () => {
    expect(readiness(needs, new Map([['motor', 30]]), 0, 4).enough).toBe(0);
    expect(readiness([needs[3] as ReadyNeed], new Map(), 5, 4).enough).toBeNull();
  });

  it('adds a part listed twice and treats a bad group size as one', () => {
    const twice: ReadyNeed[] = [
      { item: 'Motor', qty: 1, part: { id: 'motor', per: 'learner' } },
      { item: 'Motor', qty: 1, part: { id: 'motor', per: 'learner' } }
    ];
    expect(readiness(twice, new Map([['motor', 7]]), 2, 0).enough).toBe(3);
  });
});
