import { describe, expect, it } from 'vitest';
import { hasCallouts, pictureKey } from './callouts';

describe('pictureKey', () => {
  it('turns each bracketed number into a mark', () => {
    expect(
      pictureKey('A person (1) locked out, while a figure (2) sends messages (3) to friends.')
    ).toEqual([
      { text: 'A person' },
      { numbers: ['1'] },
      { text: ' locked out, while a figure' },
      { numbers: ['2'] },
      { text: ' sends messages' },
      { numbers: ['3'] },
      { text: ' to friends.' }
    ]);
  });

  it('reads lists of numbers in one bracket', () => {
    expect(pictureKey('Two micro:bits (1 and 2) with waves (3).')[1]).toEqual({
      numbers: ['1', '2']
    });
    expect(pictureKey('Two bills (1, 2) side by side.')[1]).toEqual({ numbers: ['1', '2'] });
  });

  it('leaves other brackets as words', () => {
    expect(pictureKey('A gear (the big one) turns.')).toEqual([
      { text: 'A gear (the big one) turns.' }
    ]);
    expect(hasCallouts('A gear (the big one) turns.')).toBe(false);
  });
});
