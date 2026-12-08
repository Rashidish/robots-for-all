import { describe, expect, it } from 'vitest';
import { expired, referenceFromHash } from './quote';

describe('quotes (KS-a3)', () => {
  it('reads the reference from the address', () => {
    expect(referenceFromHash('#Q-2026-7KQ4MZ')).toBe('Q-2026-7KQ4MZ');
    expect(referenceFromHash('#q-2026-7kq4mz')).toBe('Q-2026-7KQ4MZ');
    expect(referenceFromHash('#Q-2026-7KQ4M0')).toBeNull();
    expect(referenceFromHash('')).toBeNull();
    expect(referenceFromHash('#<script>')).toBeNull();
  });

  it('a quote is valid to the end of its last day', () => {
    expect(expired({ valid_until: '2027-01-07' }, '2027-01-07')).toBe(false);
    expect(expired({ valid_until: '2027-01-07' }, '2027-01-08')).toBe(true);
  });
});
