// Shop → Price list (robot-parts-next §2.5).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type Catalogue,
  checkCatalogue,
  dueForCheck,
  lessonsUsing,
  nameKey,
  parsePriceList,
  withNewPart,
  withoutPart,
  withPrices,
  wordsWith
} from './parts';
import { canManageShop } from './roles';

const root = join(import.meta.dirname, '../../../../');
const cat = JSON.parse(
  readFileSync(join(root, 'content/parts/catalogue.json'), 'utf8')
) as Catalogue;
const ids = new Set(cat.parts.map((p) => p.id));
const TODAY = '2026-11-30';

describe('Shop → Price list', () => {
  it('reads a price list, header and all, and rejects what the spec rejects', () => {
    const { rows, problems } = parsePriceList(
      [
        'part,low,high,date',
        'hobby-motor, 18, 35, 2026-11-28',
        'flux-capacitor,1,2,2026-11-28',
        'microbit,500,400,2026-11-28',
        'prestik,20,30,2027-01-01',
        'glue-stick,ten,20,2026-11-28',
        'hobby-motor,18,35,2026-11-28',
        ''
      ].join('\n'),
      ids,
      TODAY
    );
    expect(rows).toEqual([{ id: 'hobby-motor', low: 18, high: 35, checked: '2026-11-28' }]);
    expect(problems).toEqual([
      'line 3: no part "flux-capacitor" in the catalogue',
      'line 4: the low price is above the high price',
      'line 5: the date checked is in the future',
      'line 6: prices are rand amounts, like 15 and 25',
      'line 7: "hobby-motor" is listed twice'
    ]);
  });

  it('shows each change side by side, leaving unchanged parts out', () => {
    const motor = cat.parts.find((p) => p.id === 'hobby-motor');
    const { next, changes } = withPrices(cat, [
      { id: 'hobby-motor', low: 18, high: 35, checked: '2026-11-28' },
      ...(motor ? [{ id: 'microbit', low: 300, high: 450, checked: '2026-11-30' }] : [])
    ]);
    expect(changes).toEqual([
      {
        id: 'hobby-motor',
        before: { zar: motor?.zar, checked: motor?.checked },
        after: { zar: [18, 35], checked: '2026-11-28' }
      }
    ]);
    expect(next.parts.find((p) => p.id === 'hobby-motor')?.zar).toEqual([18, 35]);
    expect(next.parts).toHaveLength(cat.parts.length);
  });

  it('adds a part with the same checks as the build (6 V, coin cells)', () => {
    const part = {
      id: 'buzzer',
      zar: [10, 25] as [number, number],
      checked: TODAY,
      per: 'group' as const,
      kind: 'electronics' as const,
      source: 'Shop A and Shop B',
      voltage: '9 V',
      adult_help: false
    };
    const { next, problems } = withNewPart(cat, part, 'Piezo buzzer');
    expect(problems).toEqual([]);
    const topics = { machines: new Set<string>(['pin-and-key']), electronics: new Set<string>() };
    expect(checkCatalogue(next, TODAY, topics).problems).toContain(
      'part "buzzer": battery-only, low voltage: at most 6 V'
    );
    expect(withNewPart(cat, { ...part, id: 'microbit' }, 'x').problems).toEqual([
      'there is already a part "microbit"',
      'give the part a name'
    ]);
    const words = wordsWith('{\n  "a_b": "c"\n}\n', 'piezo-buzzer', 'Piezo buzzer');
    expect(JSON.parse(words)).toEqual({ a_b: 'c', [nameKey('piezo-buzzer')]: 'Piezo buzzer' });
  });

  it('retires a part only when no lesson uses it', () => {
    const lessons = [
      { id: 'p1-crank-01', text: '  - { item: straw, qty: 3, part: drinking-straw }\n' },
      { id: 'p2-art-01', text: '  - { item: servo, qty: 1, part: micro-servo, substitute: x }\n' }
    ];
    expect(lessonsUsing('micro-servo', lessons)).toEqual(['p2-art-01']);
    expect(lessonsUsing('servo', lessons)).toEqual([]);
    expect(withoutPart(cat, 'micro-servo', ['p2-art-01']).problems).toEqual([
      '"micro-servo" is still used by: p2-art-01'
    ]);
    expect(withoutPart(cat, 'protractor', []).next.parts.some((p) => p.id === 'protractor')).toBe(
      false
    );
  });

  it('marks prices due for a check after 12 months, and only shop managers and owners edit', () => {
    expect(dueForCheck({ checked: '2025-11-01' }, TODAY)).toBe(true);
    expect(dueForCheck({ checked: '2026-01-01' }, TODAY)).toBe(false);
    expect(canManageShop(['shop_manager'])).toBe(true);
    expect(canManageShop(['owner'])).toBe(true);
    expect(canManageShop(['reviewer'])).toBe(false);
  });
});
