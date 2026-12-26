import { describe, expect, it } from 'vitest';
import { hasCardNumber } from './card-number';

describe('hasCardNumber (EV-75)', () => {
  it('finds card numbers, with or without spaces and dashes', () => {
    expect(hasCardNumber('4111111111111111')).toBe(true);
    expect(hasCardNumber('Pay with 4111 1111 1111 1111 please')).toBe(true);
    expect(hasCardNumber('card: 5500-0000-0000-0004')).toBe(true);
    expect(hasCardNumber('Amex 378282246310005')).toBe(true);
  });

  it('lets other numbers through', () => {
    expect(hasCardNumber(null)).toBe(false);
    expect(hasCardNumber('')).toBe(false);
    expect(hasCardNumber('Call 082 555 1234 or 011 555 1234')).toBe(false);
    expect(hasCardNumber('Invoice INV-2026-000123, account 62012345678')).toBe(false);
    // 16 digits that fail the Luhn check.
    expect(hasCardNumber('4111111111111112')).toBe(false);
    // Too long to be a card.
    expect(hasCardNumber('41111111111111111111111')).toBe(false);
    // Two spaces break a run.
    expect(hasCardNumber('4111  1111  1111  1111')).toBe(false);
  });
});
