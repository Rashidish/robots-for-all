import { describe, expect, it } from 'vitest';
import { goodPhone, readLink } from './link';

describe('newsletter links (NL-a2a)', () => {
  it('reads a confirmation or unsubscribe token from the hash', () => {
    const token = 'a'.repeat(32);
    expect(readLink(`#confirm=${token}`)).toEqual({ kind: 'confirm', token });
    expect(readLink(`#unsubscribe=${token}`)).toEqual({ kind: 'unsubscribe', token });
    expect(readLink(`#stopalerts=${token}`)).toEqual({ kind: 'stopalerts', token });
  });

  it('ignores anything else', () => {
    expect(readLink('')).toBeNull();
    expect(readLink('#confirm=short')).toBeNull();
    expect(readLink(`#confirm=${'a'.repeat(32)}&x=1`)).toBeNull();
    expect(readLink(`#other=${'a'.repeat(32)}`)).toBeNull();
  });
});

describe('WhatsApp numbers (NL-a2b)', () => {
  it('takes the numbers the database takes', () => {
    for (const ok of ['082 123 4567', '+27 82-123-4567', '0044 20 7946 0000', '27821234567'])
      expect(goodPhone(ok)).toBe(true);
    for (const bad of ['12345', '0821234567x', '+0821234567', ''])
      expect(goodPhone(bad)).toBe(false);
  });
});
