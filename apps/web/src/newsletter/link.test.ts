import { describe, expect, it } from 'vitest';
import { readLink } from './link';

describe('newsletter links (NL-a2a)', () => {
  it('reads a confirmation or unsubscribe token from the hash', () => {
    expect(readLink('#confirm=abcdefghijklmnop1234')).toEqual({
      kind: 'confirm',
      token: 'abcdefghijklmnop1234'
    });
    expect(readLink('#unsubscribe=AAAA_bbbb-CCCC_dddd')).toEqual({
      kind: 'unsubscribe',
      token: 'AAAA_bbbb-CCCC_dddd'
    });
  });

  it('ignores anything else', () => {
    expect(readLink('')).toBeNull();
    expect(readLink('#confirm=short')).toBeNull();
    expect(readLink('#confirm=abcdefghijklmnop1234&x=1')).toBeNull();
    expect(readLink('#other=abcdefghijklmnop1234')).toBeNull();
  });
});
