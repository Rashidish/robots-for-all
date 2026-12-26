import { describe, expect, it } from 'vitest';
import { hasCardNumber, luhnOk } from './card-number';

// The same cases as packages/db/src/card-numbers.test.ts: the page and the database agree.
const CARDS = [
  '4111 1111 1111 1111',
  'paid with 4111-1111-1111-1111 at the door',
  '5555555555554444',
  'amex 3782 822463 10005',
  '4111111111111111 1226',
  '41111111111111111226'
];
const NOT_CARDS = [
  '',
  'Call 082 555 1234 or 011 222 3333',
  '+27 82 555 1234',
  'Order T-2026-ABC234, invoice INV-2026-ABCDEF',
  'Bank account 62123456789',
  'Refunded on 2026-12-26 2026-12-27',
  '4111 1111 1111 1112',
  '0111 1111 1111 1111 1',
  'R1500 for 25 tickets'
];

describe('card numbers in free text (EV-PAY-e1)', () => {
  it('checks Luhn', () => {
    expect(luhnOk('4111111111111111')).toBe(true);
    expect(luhnOk('4111111111111112')).toBe(false);
  });
  it('finds card numbers however they are written', () => {
    for (const s of CARDS) expect(hasCardNumber(s), s).toBe(true);
  });
  it('leaves phone numbers, references, dates and bank accounts alone', () => {
    for (const s of NOT_CARDS) expect(hasCardNumber(s), s).toBe(false);
  });
});
