import { describe, expect, it } from 'vitest';
import { classKit, groupsFor, lessonsFromQuery, type KitPart } from './kit';

const parts: KitPart[] = [
  { id: 'straw', zar: [0.5, 1], per: 'learner', kind: 'material' },
  { id: 'glue', zar: [15, 30], per: 'group', kind: 'consumable' },
  { id: 'scissors', zar: [20, 50], per: 'group', kind: 'tool', adult_help: true },
  { id: 'torch', zar: [30, 80], per: 'class', kind: 'tool' },
  { id: 'motor', zar: [15, 40], per: 'group', kind: 'electronics' }
];
const cat = new Map(parts.map((p) => [p.id, p]));

describe('class kit', () => {
  it('counts groups, rounding up', () => {
    expect(groupsFor(30, 4)).toBe(8);
    expect(groupsFor(0, 4)).toBe(0);
    expect(groupsFor(5, 0)).toBe(5);
  });

  it('counts each part by how it is shared', () => {
    const kit = classKit(
      [
        {
          id: 'a',
          needs: [
            { part: 'straw', item: 'straw', qty: 3 },
            { part: 'glue', item: 'glue', qty: 1 },
            { part: 'torch', item: 'torch', qty: 1 }
          ]
        }
      ],
      cat,
      30,
      4
    );
    expect(kit.groups).toBe(8);
    const count = Object.fromEntries(kit.lines.map((l) => [l.part.id, l.count]));
    expect(count).toEqual({ straw: 90, glue: 8, torch: 1 });
    expect(kit.real).toEqual([45 + 120 + 30, 90 + 240 + 80]);
  });

  it('adds up materials across lessons but reuses tools and electronics', () => {
    const lesson = (id: string, motors: number) => ({
      id,
      needs: [
        { part: 'straw', item: 'straw', qty: 2 },
        { part: 'scissors', item: 'scissors', qty: 1 },
        { part: 'motor', item: 'motor', qty: motors }
      ]
    });
    const kit = classKit([lesson('a', 1), lesson('b', 2)], cat, 8, 4);
    const count = Object.fromEntries(kit.lines.map((l) => [l.part.id, l.count]));
    expect(count).toEqual({ straw: 32, scissors: 2, motor: 4 });
    expect(kit.adultHelp.map((p) => p.id)).toEqual(['scissors']);
  });

  it('counts stand-ins as free and lists free-text things once', () => {
    const kit = classKit(
      [
        {
          id: 'a',
          needs: [
            { part: 'straw', item: 'straw', qty: 2, substitute: 'rolled paper' },
            { item: 'phone', qty: 1 },
            { item: 'Phone', qty: 1 }
          ]
        }
      ],
      cat,
      10,
      4
    );
    expect(kit.lines[0]).toMatchObject({ count: 20, standInCount: 0, substitute: 'rolled paper' });
    expect(kit.standIns).toEqual([0, 0]);
    expect(kit.real).toEqual([10, 20]);
    expect(kit.also).toEqual([{ item: 'phone', qty: 1, lesson: 'a' }]);
  });

  it('is empty with no learners', () => {
    const kit = classKit([{ id: 'a', needs: [{ part: 'torch', item: 't', qty: 1 }] }], cat, 0, 4);
    expect(kit.lines).toEqual([]);
  });

  it('reads lesson ids from the address', () => {
    const known = new Set(['a', 'b']);
    expect(lessonsFromQuery('?lessons=b,a,zz,b', known)).toEqual(['b', 'a']);
    expect(lessonsFromQuery('', known)).toEqual([]);
  });
});
