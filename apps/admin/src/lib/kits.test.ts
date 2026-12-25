import { describe, expect, it } from 'vitest';
import {
  centsToRand,
  handoffCsv,
  kitCostRange,
  kitPartsText,
  localPhone,
  parseKitParts,
  randToCents
} from './kits';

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

describe("the partner's hand-off CSV (KS-c1)", () => {
  const row = {
    reference: 'O-2026-7KQ4MZ',
    partner_sku: 'CK-RHINO',
    kit: 'rhino-kit',
    kit_name: 'Rhino kit, small',
    qty: 2,
    po_number: null,
    name: '=HYPERLINK("x")',
    line1: '12 School Road',
    line2: null,
    town: 'Durban',
    province: 'KZN',
    postal_code: '4001',
    phone: '+27 82 123 4567'
  };
  it('writes one row per kit line with a header, quoting and escaping formulas', () => {
    const csv = handoffCsv([row]);
    const [head, line] = csv.split('\r\n');
    expect(head).toBe(
      'order,partner_sku,kit,kit_name,qty,po_number,deliver_to,street,street_2,town,province,postal_code,phone'
    );
    expect(line).toBe(
      'O-2026-7KQ4MZ,CK-RHINO,rhino-kit,"Rhino kit, small",2,,"\'=HYPERLINK(""x"")",12 School Road,,Durban,KZN,4001,082 123 4567'
    );
  });
  it('writes phone numbers the way a courier dials them', () => {
    expect(localPhone('+2782 123 4567')).toBe('082 123 4567');
    expect(localPhone('082 123 4567')).toBe('082 123 4567');
    expect(localPhone(null)).toBe('');
  });
});
