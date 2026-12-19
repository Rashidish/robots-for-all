import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHILD_DATA_BLOCKS } from '../../../../packages/events/src/cart';
import {
  currentQuote,
  ITEM_IDS,
  itemKey,
  referenceFromHash,
  servicesCheckout,
  type ServicesMenu
} from './services';

const menu = (over: Partial<ServicesMenu> = {}): ServicesMenu => ({
  priced: true,
  organiser: 'organiser',
  discount_bp: 1000,
  sponsor: null,
  items: [
    {
      id: 'timed_run',
      kind: 'block',
      module: null,
      basis: 'per_event',
      price_cents: 5000,
      allowed: true
    },
    {
      id: 'registration',
      kind: 'block',
      module: null,
      basis: 'per_participant',
      price_cents: 200,
      allowed: true
    },
    {
      id: 'big_screen',
      kind: 'service',
      module: null,
      basis: 'per_event',
      price_cents: 9900,
      allowed: false
    }
  ],
  packages: [{ id: 'starter', name: 'Starter', price_cents: 6000, items: ['timed_run'] }],
  order: null,
  ...over
});

describe('event services on the site', () => {
  it('totals what is chosen, as the database does', () => {
    const q = currentQuote(menu(), ['timed_run', 'registration', 'big_screen'], null, 10, 0);
    // 5000 + 10 × 200 = 7000, 10% off; big_screen is not included for this event.
    expect(q).toMatchObject({ subtotal_cents: 7000, discount_cents: 700, total_cents: 6300 });
    expect(q.lines.map((l) => l.id)).toEqual(['timed_run', 'registration']);
    const p = currentQuote(menu(), ['timed_run', 'registration'], 'starter', 10, 0);
    expect(p).toMatchObject({ subtotal_cents: 8000, total_cents: 7200 });
  });

  it('is free while not priced, and a sponsor pays', () => {
    expect(currentQuote(menu({ priced: false }), ['timed_run'], 'starter', 5, 0).total_cents).toBe(
      0
    );
    expect(currentQuote(menu({ sponsor: 'Rhino Fund' }), ['timed_run'], null, 0, 0)).toMatchObject({
      total_cents: 4500,
      to_pay_cents: 0
    });
  });

  it('has words for every item', () => {
    const en = JSON.parse(
      readFileSync(join(import.meta.dirname, '../../../../content/i18n/en.json'), 'utf8')
    ) as Record<string, string>;
    for (const id of ITEM_IDS) expect(en[itemKey(id)], id).toBeTruthy();
    for (const id of CHILD_DATA_BLOCKS) expect(en[`comp_svc_child_${id}`], id).toBeTruthy();
  });

  it('reads the reference from the hash and asks the shop for the checkout', async () => {
    expect(referenceFromHash('#s-2026-abc234')).toBe('S-2026-ABC234');
    expect(referenceFromHash('#T-2026-ABC234')).toBeNull();
    const ok = (async () => Response.json({ url: '/shop/test-pay?x=1' })) as typeof fetch;
    expect(await servicesCheckout('tok', 'S-2026-ABC234', ok)).toBe('/shop/test-pay?x=1');
    const evil = (async () => Response.json({ url: 'javascript:alert(1)' })) as typeof fetch;
    await expect(servicesCheckout('tok', 'S-2026-ABC234', evil)).rejects.toThrow(/bad link/);
    const no = (async () => Response.json({ error: 'sign in' }, { status: 401 })) as typeof fetch;
    await expect(servicesCheckout('tok', 'S-2026-ABC234', no)).rejects.toThrow(/sign in/);
  });
});
