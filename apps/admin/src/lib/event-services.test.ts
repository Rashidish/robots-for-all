import { describe, expect, it } from 'vitest';
import { itemName, packageId, parseDiscount, parsePrice, parsePriceFor } from './event-services';

describe('event services forms', () => {
  it('reads a price: free needs no amount, the others need rand', () => {
    expect(parsePrice('free', '12')).toEqual({ ok: true, basis: 'free', cents: null });
    expect(parsePrice('per_event', 'R 50')).toEqual({ ok: true, basis: 'per_event', cents: 5000 });
    expect(parsePrice('per_participant', '2,50')).toEqual({
      ok: true,
      basis: 'per_participant',
      cents: 250
    });
    expect(parsePrice('per_ticket', '').ok).toBe(false);
    expect(parsePrice('monthly', '5').ok).toBe(false);
  });

  it('reads a discount as basis points, empty removes it', () => {
    expect(parseDiscount('10')).toEqual({ ok: true, bp: 1000 });
    expect(parseDiscount('12.5%')).toEqual({ ok: true, bp: 1250 });
    expect(parseDiscount('')).toEqual({ ok: true, bp: null });
    expect(parseDiscount('101').ok).toBe(false);
    expect(parseDiscount('ten').ok).toBe(false);
  });

  it('makes package ids and item names', () => {
    expect(packageId('Starter pack!')).toBe('starter_pack');
    expect(packageId('9')).toBeNull();
    expect(itemName('qr_check_in')).toBe('Qr check in');
  });
});

describe('prices for a kind of organiser or an organisation (EV-FO-b3b)', () => {
  it('reads who the price is for', () => {
    expect(parsePriceFor('kind:school')).toEqual({ ok: true, organiser: 'school', org: null });
    const id = '00000000-0000-4000-8000-000000000011';
    expect(parsePriceFor(`org:${id}`)).toEqual({ ok: true, organiser: null, org: id });
    expect(parsePriceFor('kind:official')).toEqual({ ok: false });
    expect(parsePriceFor('org:nope')).toEqual({ ok: false });
    expect(parsePriceFor('')).toEqual({ ok: false });
  });
});
