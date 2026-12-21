import { describe, expect, it } from 'vitest';
import { CHIP_PROFILES, profileForChips } from './chips';

const PCA = { id: 'pca-board', detect: [64, 112] };
const SERVO = { id: 'servo-board', detect: [64] };
const OTHER = { id: 'other-board', detect: [65] };

describe('the chip check (IR-8c2)', () => {
  it('names the profile whose addresses were all found, the most specific one', () => {
    expect(profileForChips([25, 64, 112], [SERVO, PCA])).toBe('pca-board');
    expect(profileForChips([25, 64], [SERVO, PCA])).toBe('servo-board');
    expect(profileForChips([25], [SERVO, PCA])).toBeNull();
  });

  it('confirms nothing when two profiles fit equally well', () => {
    expect(profileForChips([64, 65], [SERVO, OTHER])).toBeNull();
  });

  it('uses only published profiles that list addresses', () => {
    for (const p of CHIP_PROFILES) expect(p.detect.length).toBeGreaterThan(0);
  });
});
