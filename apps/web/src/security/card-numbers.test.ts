import { describe, expect, it } from 'vitest';
import { hasCardNumber, luhnOk } from './card-numbers';

describe('card numbers in free text (EV-PAY-e1)', () => {
  it('finds card numbers written in the usual ways', () => {
    expect(hasCardNumber('4111111111111111')).toBe(true);
    expect(hasCardNumber('my card is 4111 1111 1111 1111 thanks')).toBe(true);
    expect(hasCardNumber('5500-0000-0000-0004')).toBe(true);
    expect(hasCardNumber('amex 3782 822463 10005')).toBe(true);
    expect(hasCardNumber('4111 1111 1111 1111 123')).toBe(true);
  });

  it('leaves ordinary notes alone', () => {
    expect(hasCardNumber('Paid R50 cash at 14:30, change R20')).toBe(false);
    expect(hasCardNumber('Call 082 555 1234')).toBe(false);
    expect(hasCardNumber('4111 1111 1111 1112')).toBe(false);
    expect(hasCardNumber('0000 0000 0000 0000')).toBe(false);
    expect(hasCardNumber('Reference INV-2026-000123')).toBe(false);
    expect(hasCardNumber('')).toBe(false);
    expect(hasCardNumber(null)).toBe(false);
  });

  it('runs the Luhn check', () => {
    expect(luhnOk('79927398713')).toBe(true);
    expect(luhnOk('79927398710')).toBe(false);
    expect(luhnOk('1111111111111')).toBe(false);
  });
});
