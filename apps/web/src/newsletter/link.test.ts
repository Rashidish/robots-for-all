import { describe, expect, it } from 'vitest';
import { readLink } from './link';

describe('newsletter links (NL-a2a)', () => {
  it('reads a confirmation or unsubscribe token from the hash', () => {
    const token = 'a'.repeat(32);
    expect(readLink(`#confirm=${token}`)).toEqual({ kind: 'confirm', token });
    expect(readLink(`#unsubscribe=${token}`)).toEqual({ kind: 'unsubscribe', token });
  });

  it('ignores anything else', () => {
    expect(readLink('')).toBeNull();
    expect(readLink('#confirm=short')).toBeNull();
    expect(readLink(`#confirm=${'a'.repeat(32)}&x=1`)).toBeNull();
    expect(readLink(`#other=${'a'.repeat(32)}`)).toBeNull();
  });
});
