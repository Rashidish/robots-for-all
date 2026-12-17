import { describe, expect, it } from 'vitest';
import { voiceText, voiceTextHash } from './hash';

describe('voice text hash (VO-5)', () => {
  it('ignores how lines and spaces fall', () => {
    expect(voiceText('  Turn the\n\ncrank   slowly. ')).toBe('Turn the crank slowly.');
    expect(voiceTextHash('Turn the\ncrank')).toBe(voiceTextHash('Turn the crank'));
  });

  it('changes when a word changes', () => {
    expect(voiceTextHash('Turn the crank')).not.toBe(voiceTextHash('Turn the handle'));
    expect(voiceTextHash('')).toMatch(/^[0-9a-f]{64}$/);
  });
});
