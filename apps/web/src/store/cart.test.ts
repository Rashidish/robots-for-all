import { describe, expect, it } from 'vitest';
import {
  CART_KEY,
  cartTotals,
  coveringKits,
  kitsFromHash,
  kitsHash,
  learnerHere,
  loadKits,
  rand,
  readCart,
  setQty,
  type StoreKit,
  writeCart
} from './cart';

const kit = (id: string, over: Partial<StoreKit> = {}): StoreKit => ({
  id,
  kind: 'robot',
  name: id,
  about: null,
  source: null,
  groups: null,
  status: 'available',
  price_cents: 10000,
  vat_cents: 1500,
  delivery_cents: 6000,
  parts: [],
  ...over
});

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m
  };
}

describe('the cart (KS-a2)', () => {
  it('keeps kit ids and numbers only, and drops anything odd', () => {
    const s = memory({ [CART_KEY]: '{"rhino":2,"BAD ID":1,"fan":0,"car":2.5,"bot":500}' });
    expect(readCart(s)).toEqual({ rhino: 2, bot: 99 });
    expect(readCart(memory({ [CART_KEY]: 'not json' }))).toEqual({});
    expect(readCart(null)).toEqual({});
    writeCart(s, { rhino: 1 });
    expect(s.m.get(CART_KEY)).toBe('{"rhino":1}');
    writeCart(s, {});
    expect(s.m.has(CART_KEY)).toBe(false);
  });

  it('sets and removes kits', () => {
    expect(setQty({}, 'rhino', 2)).toEqual({ rhino: 2 });
    expect(setQty({ rhino: 2 }, 'rhino', 0)).toEqual({});
    expect(setQty({}, 'rhino', 1000)).toEqual({ rhino: 99 });
  });

  it('adds up at the server prices, one delivery for the largest box', () => {
    const kits = [
      kit('rhino'),
      kit('class', { price_cents: 50000, vat_cents: 7500, delivery_cents: 12000 }),
      kit('old', { status: 'sold_out' })
    ];
    const t = cartTotals({ rhino: 2, class: 1, old: 1, missing: 3 }, kits);
    expect(t.lines.map((l) => [l.kit.id, l.qty])).toEqual([
      ['rhino', 2],
      ['class', 1]
    ]);
    expect(t.gone).toEqual(['old', 'missing']);
    expect([t.subtotal, t.vat, t.delivery, t.total]).toEqual([70000, 10500, 12000, 92500]);
    expect(cartTotals({}, kits).total).toBe(0);
  });

  it('writes rand', () => {
    expect(rand(129950).replace(/\s/g, ' ')).toMatch(/^R1 ?299[.,]50$/);
  });

  it('knows a learner is signed in on this phone', () => {
    expect(learnerHere(memory({ 'rfa-learner-now': '{"id":"l1"}' }))).toBe(true);
    expect(learnerHere(memory())).toBe(false);
    expect(learnerHere(null)).toBe(false);
  });

  it('reads the kits signed out', async () => {
    let seen: RequestInit | undefined;
    const post = (async (url: string, init: RequestInit) => {
      seen = init;
      expect(url).toBe('/db/rest/v1/rpc/store_kits');
      return new Response(JSON.stringify([kit('rhino')]), { status: 200 });
    }) as unknown as typeof fetch;
    expect((await loadKits(post)).map((k) => k.id)).toEqual(['rhino']);
    expect(seen?.credentials).toBe('omit');
    expect(new Headers(seen?.headers).has('authorization')).toBe(false);
    const fail = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
    await expect(loadKits(fail)).rejects.toThrow('store 503');
  });
});

describe('kits for a community project (PL-d4)', () => {
  const parts = [
    { part: 'hobby-motor', qty: 1 },
    { part: 'wooden-skewer', qty: 3 }
  ];
  const all = [
    kit('big', { price_cents: 30000, parts: [...parts, { part: 'aa-battery', qty: 2 }] }),
    kit('small', { price_cents: 20000, parts: [{ part: 'hobby-motor', qty: 1 }] }),
    kit('short', {
      parts: [
        { part: 'hobby-motor', qty: 1 },
        { part: 'wooden-skewer', qty: 2 }
      ]
    }),
    kit('cheap', { price_cents: 15000, parts }),
    kit('gone', { price_cents: 100, status: 'sold_out', parts })
  ];
  it('lists kits on sale with every part, enough of each, cheapest first', () => {
    expect(coveringKits(parts, all).map((k) => k.id)).toEqual(['cheap', 'big']);
    expect(coveringKits([], all)).toEqual([]);
  });
  it('carries the kit ids in the store address', () => {
    expect(kitsHash(['cheap', 'big'])).toBe('#kits=cheap,big');
    expect(kitsFromHash('#kits=cheap,big')).toEqual(['cheap', 'big']);
    expect(kitsFromHash('#for=p1-crank-01')).toBeNull();
    expect(kitsFromHash('#kits=Bad Id')).toBeNull();
  });
});
