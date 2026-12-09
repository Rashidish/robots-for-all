import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { storesProblems } from './stores';
import { catalogueProblems, randRange, shareablePart, totals, volts } from './parts';

const part = (over: Record<string, unknown> = {}) => ({
  id: 'hobby-motor',
  zar: [15, 40],
  checked: '2026-11-30',
  per: 'group',
  kind: 'electronics',
  source: 'AI estimate: check in two shops',
  voltage: '3–6 V',
  electronic: 'dc-motor',
  ...over
});
const known = { machines: new Set(['crank']), electronics: new Set(['dc-motor']) };
const check = (parts: unknown[], today = '2026-11-30') =>
  catalogueProblems({ parts }, today, known);

describe('parts catalogue (robot-parts-next §2.1, §2.4)', () => {
  it('accepts a good part, and the real catalogue', () => {
    expect(check([part()])).toEqual({ problems: [], warnings: [] });
    const real = JSON.parse(
      readFileSync(new URL('../../../content/parts/catalogue.json', import.meta.url), 'utf8')
    ) as {
      parts: unknown[];
    };
    const shops: unknown = JSON.parse(
      readFileSync(new URL('../../../content/parts/stores.json', import.meta.url), 'utf8')
    );
    // The topics that exist, read from their folders (the build does the same).
    const topics = (kind: string) =>
      new Set(
        readdirSync(new URL(`../../../content/${kind}/`, import.meta.url), {
          withFileTypes: true
        })
          .filter((d) => d.isDirectory() && d.name !== 'maps')
          .map((d) => d.name)
      );
    expect(
      catalogueProblems(real, '2026-12-02', {
        machines: topics('machines'),
        electronics: topics('electronics'),
        stores: new Map(storesProblems(shops, '2026-12-02').stores.map((s) => [s.id, s]))
      }).problems
    ).toEqual([]);
  });

  it('fails over 6 V, coin or button cells, LiPo below Grade 7', () => {
    expect(check([part({ voltage: '9 V' })]).problems).toEqual([
      'part "hobby-motor": battery-only, low voltage: at most 6 V'
    ]);
    expect(check([part({ battery: 'coin' })]).problems).toEqual([
      'part "hobby-motor": never coin or button cells (dangerous if swallowed)'
    ]);
    expect(check([part({ battery: 'lipo', min_grade: 5 })]).problems).toEqual([
      'part "hobby-motor": LiPo only in the Senior Phase: set min_grade 7 or more'
    ]);
    expect(check([part({ battery: 'lipo', min_grade: 7 })]).problems).toEqual([]);
  });

  it('fails on twice-listed ids, a low above a high, unknown topics and future dates', () => {
    expect(
      check([
        part(),
        part({ zar: [50, 40] }),
        part({ id: 'crank-kit', electronic: 'gearbox' }),
        part({ id: 'later', checked: '2027-01-01' })
      ]).problems
    ).toEqual([
      'part "hobby-motor": listed twice',
      'part "hobby-motor": the low price is above the high price',
      'part "crank-kit": Electronics topic "gearbox" not found',
      'part "later": checked on a date in the future'
    ]);
  });

  it('warns on prices over 12 months old', () => {
    expect(check([part({ checked: '2025-11-01' })], '2026-11-30').warnings).toEqual([
      'part "hobby-motor": price checked 2025-11-01, over 12 months ago: due for a price check'
    ]);
  });

  it('works out both totals: stand-ins cost nothing', () => {
    const straw = { ...part({ id: 'drinking-straw', zar: [0.5, 1] }) } as never;
    const motor = part() as never;
    expect(
      totals([
        { item: 'straw', qty: 3, part: straw, substitute: 'pen tube' },
        { item: 'motor', qty: 1, part: motor },
        { item: 'phone', qty: 1 }
      ])
    ).toEqual({ standIns: [15, 40], real: [17, 43], unpriced: 1 });
    expect(randRange([0, 10])).toBe('R0–R10');
    expect(randRange([5, 5])).toBe('R5');
    expect(volts('4.5 V (3 × AA)')).toEqual([4.5]);
  });
});

describe('parts the project library accepts (PL-18)', () => {
  it('takes low-voltage parts and refuses coin, button and lithium cells', () => {
    expect(shareablePart({})).toBe(true);
    expect(shareablePart({ voltage: '3–6 V', battery: 'aa' })).toBe(true);
    expect(shareablePart({ voltage: '9 V' })).toBe(false);
    expect(shareablePart({ voltage: '3 V', battery: 'coin' })).toBe(false);
    expect(shareablePart({ voltage: '3.7 V', battery: 'lipo' })).toBe(false);
  });
});
