import { describe, expect, it } from 'vitest';
import { limitUse } from './limit-use';

describe('limitUse (MOD-27)', () => {
  it('warns at 80% and at the cap', () => {
    expect(limitUse(7, 10)?.state).toBe('ok');
    expect(limitUse(8, 10)?.state).toBe('near');
    expect(limitUse(10, 10)?.state).toBe('full');
    expect(limitUse(12, 10)?.state).toBe('full');
  });
  it('shows nothing without a measure or with a cap of 0', () => {
    expect(limitUse(null, 10)).toBeNull();
    expect(limitUse(3, null)).toBeNull();
    expect(limitUse(0, 0)).toBeNull();
  });
});
