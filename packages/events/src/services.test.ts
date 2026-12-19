import { describe, expect, it } from 'vitest';
import { itemCents, quote, SERVICE_ITEMS } from './services';

describe('event services (EV-47)', () => {
  it('lists every block once and the services around them', () => {
    const ids = SERVICE_ITEMS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.slice(0, 4)).toEqual(['qr_check_in', 'tickets', 'door_sales', 'big_screen']);
    expect(ids).toContain('knockout_score');
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z_]{1,39}$/);
  });

  it('prices an item by event, participant or ticket; unpriced is free', () => {
    const q = { participants: 40, tickets: 100 };
    expect(itemCents({ id: 'a', basis: 'per_event', price_cents: 5000 }, q)).toBe(5000);
    expect(itemCents({ id: 'a', basis: 'per_participant', price_cents: 200 }, q)).toBe(8000);
    expect(itemCents({ id: 'a', basis: 'per_ticket', price_cents: 50 }, q)).toBe(5000);
    expect(itemCents({ id: 'a', basis: 'per_event', price_cents: null }, q)).toBe(0);
    expect(itemCents({ id: 'a', basis: 'free', price_cents: null }, q)).toBe(0);
  });

  it('adds a package, leaves its items out, and takes off the discount', () => {
    const prices = [
      { id: 'tickets', basis: 'per_event' as const, price_cents: 10000 },
      { id: 'knockout_score', basis: 'per_event' as const, price_cents: 3333 },
      { id: 'branding', basis: 'per_event' as const, price_cents: 2000 }
    ];
    const q = quote(
      ['tickets', 'knockout_score', 'branding', 'tickets'],
      prices,
      { participants: 0, tickets: 0 },
      { items: ['tickets'], price_cents: 5000 },
      1500
    );
    expect(q.lines).toEqual([
      { id: 'tickets', included: true, cents: 0 },
      { id: 'knockout_score', included: false, cents: 3333 },
      { id: 'branding', included: false, cents: 2000 }
    ]);
    expect(q.subtotal_cents).toBe(10333);
    expect(q.discount_cents).toBe(1549);
    expect(q.total_cents).toBe(8784);
  });
});
