import { describe, expect, it } from 'vitest';
import type { StoreKit } from '../store/cart';
import type { Item } from './inventory';
import { addToCart, reorderBasket, shoppingList, shoppingText } from './reorder';

const item = (over: Partial<Item>): Item => ({
  id: 'i1',
  class_id: null,
  kind: 'consumable',
  part: null,
  name: null,
  quantity: 2,
  place: null,
  condition: 'good',
  source: null,
  reorder_level: 5,
  flagged: false,
  updated_at: '2026-12-20T08:00:00Z',
  kit_parts: [],
  may_change: true,
  ...over
});
const kit = (over: Partial<StoreKit>): StoreKit => ({
  id: 'k1',
  kind: 'robot',
  name: 'Kit',
  about: null,
  source: null,
  groups: null,
  status: 'available',
  price_cents: 10000,
  vat_cents: 1500,
  delivery_cents: 5000,
  parts: [],
  ...over
});
const names: Record<string, string> = { 'glue-stick': 'Glue stick', 'drinking-straw': 'Straws' };
const partName = (id: string) => names[id] ?? id;

describe('reorder (IN-b3)', () => {
  const items = [
    item({ id: 'a', part: 'glue-stick', quantity: 2, reorder_level: 5 }),
    item({ id: 'b', part: 'drinking-straw', quantity: 40, reorder_level: 20 }),
    item({ id: 'c', name: 'Masking tape', quantity: 0, reorder_level: 2 }),
    item({ id: 'd', kind: 'part', part: 'drinking-straw', quantity: 1, reorder_level: null })
  ];

  it('lists only what is running low, enough to fill back up, with rand ranges', () => {
    const list = shoppingList(items, partName, { 'glue-stick': [3, 6] });
    expect(list).toEqual([
      { name: 'Glue stick', part: 'glue-stick', have: 2, reorderAt: 5, buy: 8, zar: [24, 48] },
      { name: 'Masking tape', part: null, have: 0, reorderAt: 2, buy: 4, zar: null }
    ]);
    expect(shoppingText(list, ([lo, hi]) => `R${String(lo)}–R${String(hi)}`)).toBe(
      '8 × Glue stick (R24–R48)\n4 × Masking tape'
    );
  });

  it('fills a basket with the cheapest refill kit that has each low part', () => {
    const kits = [
      kit({ id: 'big', price_cents: 50000, parts: [{ part: 'glue-stick', qty: 4 }] }),
      kit({
        id: 'refill',
        kind: 'refill',
        price_cents: 90000,
        parts: [{ part: 'glue-stick', qty: 20 }]
      }),
      kit({
        id: 'gone',
        kind: 'refill',
        status: 'sold_out',
        parts: [{ part: 'glue-stick', qty: 1 }]
      })
    ];
    expect(reorderBasket(items, kits)).toEqual({
      cart: { refill: 1 },
      kits: ['refill'],
      unmatched: ['c']
    });
    expect(reorderBasket(items, [])).toMatchObject({ cart: {}, unmatched: ['a', 'c'] });
  });

  it('adds the basket to the cart already on the phone', () => {
    expect(addToCart({ refill: 2, other: 1 }, { refill: 1, new: 1 })).toEqual({
      refill: 3,
      other: 1,
      new: 1
    });
  });
});
