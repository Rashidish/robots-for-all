import { describe, expect, it } from 'vitest';
import {
  basketCents,
  basketProblems,
  donationCents,
  emptyItemForm,
  formFromItem,
  itemPayload,
  itemProblems,
  lineText,
  type MerchItem,
  orderLines,
  saleReferenceFromHash,
  salesCheckout
} from './sales';

const shirt: MerchItem = {
  id: 'a',
  name: 'Rhino T-shirt',
  about: null,
  price_cents: 12000,
  sizes: ['S', 'M'],
  on_sale: true,
  stock: 5,
  left: 2
};
const cap: MerchItem = { ...shirt, id: 'b', name: 'Cap', price_cents: 6000, sizes: [], left: null };

describe('event sales helpers', () => {
  it('builds order lines and the basket price', () => {
    const basket = { a: { qty: 2, size: 'M' }, b: { qty: 1, size: 'M' } };
    expect(orderLines([shirt, cap], basket)).toEqual([
      { item: 'a', size: 'M', qty: 2 },
      { item: 'b', size: null, qty: 1 }
    ]);
    expect(basketCents([shirt, cap], basket)).toBe(30000);
    expect(orderLines([shirt], { a: { qty: 0, size: '' } })).toEqual([]);
  });

  it('checks the basket and the donation', () => {
    expect(basketProblems([shirt], {}, '')).toEqual(['comp_sale_nothing']);
    expect(basketProblems([shirt], { a: { qty: 1, size: '' } }, '')).toEqual([
      'comp_sale_pick_size'
    ]);
    expect(basketProblems([shirt], { a: { qty: 3, size: 'S' } }, '')).toEqual([
      'comp_sale_not_enough'
    ]);
    expect(basketProblems([shirt], {}, '5')).toEqual(['comp_sale_give_range']);
    expect(basketProblems([shirt], {}, 'ten')).toEqual(['comp_sale_give_range']);
    expect(basketProblems([shirt], {}, '50')).toEqual([]);
    expect(donationCents('')).toBe(0);
    expect(donationCents('12,50')).toBe(1250);
  });

  it('round-trips the item form', () => {
    expect(itemProblems(emptyItemForm())).toEqual([
      'comp_sale_item_name_bad',
      'comp_sale_item_price_bad'
    ]);
    const f = formFromItem(shirt);
    expect(f.price).toBe('120.00');
    expect(itemProblems(f)).toEqual([]);
    expect(itemPayload(f)).toEqual({
      name: 'Rhino T-shirt',
      about: '',
      price_cents: 12000,
      stock: 5,
      sizes: ['S', 'M'],
      on_sale: true
    });
    expect(itemProblems({ ...f, stock: '-1' })).toEqual(['comp_sale_item_stock_bad']);
    expect(itemProblems({ ...f, about: 'Card 5500-0000-0000-0004' })).toEqual([
      'comp_problem_card_number'
    ]);
    expect(itemProblems({ ...f, sizes: 'a,b,c,d,e,f,g,h,i' })).toEqual([
      'comp_sale_item_sizes_bad'
    ]);
  });

  it('reads the reference and words a line', () => {
    expect(saleReferenceFromHash('#m-2026-abc234')).toBe('M-2026-ABC234');
    expect(saleReferenceFromHash('#S-2026-ABC234')).toBeNull();
    expect(lineText({ qty: 2, name: 'Rhino T-shirt', size: 'M' })).toBe('2 × Rhino T-shirt (M)');
    expect(lineText({ qty: 1, name: 'Cap', size: null })).toBe('1 × Cap');
  });

  it('asks the shop service for the card page', async () => {
    const ok = (async () => Response.json({ url: '/shop/test-pay?s=x' })) as typeof fetch;
    expect(await salesCheckout('tok', 'M-2026-ABC234', ok)).toBe('/shop/test-pay?s=x');
    const off = (async () =>
      Response.json({ error: 'card payments are not set up' }, { status: 503 })) as typeof fetch;
    await expect(salesCheckout('tok', 'M-2026-ABC234', off)).rejects.toThrow(/not set up/);
    const odd = (async () => Response.json({ url: 'http://elsewhere' })) as typeof fetch;
    await expect(salesCheckout('tok', 'M-2026-ABC234', odd)).rejects.toThrow(/bad link/);
  });
});
