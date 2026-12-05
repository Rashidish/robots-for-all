// Learner and Staff IDs (assessment FR-L3): the check character catches every single-character
// typo and every swap of two neighbours except 0 and Z (a limit of Luhn mod 32); typed IDs are
// tidied before checking.
import { describe, expect, it } from 'vitest';
import { checkChar, ID_ALPHABET, readId } from './ids';

const make = (body: string, prefix = 'RFA') =>
  `${prefix}-${body.slice(0, 4)}-${body.slice(4)}-${checkChar(body)}`;

describe('Learner and Staff IDs', () => {
  it('accepts a good ID however it is typed', () => {
    const id = make('7K3M9Q2X');
    expect(readId(id, 'RFA')).toBe(id);
    expect(readId(id.toLowerCase().replace(/-/g, ' '), 'RFA')).toBe(id);
    expect(readId(id, 'RFS')).toBeNull();
    expect(readId('RFA-7K3M', 'RFA')).toBeNull();
  });

  it('reads I and L as 1 and O as 0', () => {
    const id = make('1100ABCD');
    expect(readId(id.replace('11', 'IL').replace('00', 'oO'), 'RFA')).toBe(id);
  });

  it('catches every single-character typo and swaps of neighbours', () => {
    const body = '7K3M9Q2X';
    const good = checkChar(body);
    for (let i = 0; i < 8; i++) {
      for (const c of ID_ALPHABET) {
        if (c === body[i]) continue;
        const typo = body.slice(0, i) + c + body.slice(i + 1);
        expect(checkChar(typo)).not.toBe(good);
      }
    }
    for (let i = 0; i < 7; i++) {
      if (body[i] === body[i + 1]) continue;
      const swapped = body.slice(0, i) + body[i + 1] + body[i] + body.slice(i + 2);
      expect(checkChar(swapped)).not.toBe(good);
    }
  });
});
