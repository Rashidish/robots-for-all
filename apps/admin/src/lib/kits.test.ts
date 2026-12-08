import { describe, expect, it } from 'vitest';
import { centsToRand, kitCostRange, kitPartsText, parseKitParts, randToCents } from './kits';

const known = new Set(['hobby-motor', 'aa-battery', 'straw']);

describe('kit parts (KS-1)', () => {
  it('reads one part per line with a number', () => {
    const { parts, problems } = parseKitParts('hobby-motor 2\n\naa-battery, 4\nstraw', known);
    expect(problems).toEqual([]);
    expect(parts).toEqual([
      { part: 'hobby-motor', qty: 2 },
      { part: 'aa-battery', qty: 4 },
      { part: 'straw', qty: 1 }
    ]);
    expect(kitPartsText(parts)).toBe('hobby-motor 2\naa-battery 4\nstraw 1');
  });

  it('refuses unknown, repeated and badly written parts', () => {
    const { problems } = parseKitParts('rocket 1\nstraw 2\nstraw 3\nHobby Motor!\nstraw 0', known);
    expect(problems).toEqual([
      'line 1: "rocket" is not in the parts catalogue',
      'line 3: "straw" is listed twice',
      'line 4: write a part id and a number, e.g. "hobby-motor 2"',
      'line 5: "straw" is listed twice'
    ]);
    expect(parseKitParts('  \n', known).problems).toEqual(['A kit needs at least one part.']);
    expect(parseKitParts('straw 0', known).problems).toEqual([
      'line 1: the number must be 1 to 500'
    ]);
  });

  it('adds up the catalogue cost range', () => {
    const cat = [
      { id: 'hobby-motor', zar: [18, 35] as [number, number] },
      { id: 'straw', zar: [0, 0.5] as [number, number] }
    ];
    expect(
      kitCostRange(
        [
          { part: 'hobby-motor', qty: 2 },
          { part: 'straw', qty: 3 }
        ],
        cat
      )
    ).toEqual([36, 71.5]);
  });

  it('reads and writes rand', () => {
    expect(randToCents('149')).toBe(14900);
    expect(randToCents('R1 299,50')).toBe(129950);
    expect(randToCents('12.345')).toBeNull();
    expect(randToCents('')).toBeNull();
    expect(centsToRand(129950)).toBe('R1 299.50');
    expect(centsToRand(100)).toBe('R1.00');
  });
});
