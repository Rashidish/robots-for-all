import { describe, expect, it } from 'vitest';
import { provinceFills, provinceLabel } from './za-map';
import { ZA_PROVINCES } from '../../../../packages/places/src/provinces';

describe('the province map (IR-7b2b1)', () => {
  it('has the nine provinces, each with a path and no words in it', () => {
    expect(ZA_PROVINCES.map((p) => p.code).sort()).toEqual(
      ['ZA-EC', 'ZA-FS', 'ZA-GT', 'ZA-LP', 'ZA-MP', 'ZA-NC', 'ZA-NL', 'ZA-NW', 'ZA-WC'].sort()
    );
    for (const p of ZA_PROVINCES) expect(p.d).toMatch(/^M[\d. LMZ]+Z$/);
  });

  it('shades by share of the largest province; small and merged groups get no figure', () => {
    const fills = provinceFills([
      { cell: { region: 'Gauteng' }, value: 400, suppressed: false },
      { cell: { region: 'Western Cape' }, value: 150, suppressed: false },
      { cell: { region: 'Limpopo' }, value: 12, suppressed: false },
      { cell: { region: 'Free State' }, value: null, suppressed: true },
      { cell: { region: 'other' }, value: 25, suppressed: false },
      { cell: { region: null }, value: 30, suppressed: false }
    ]);
    const by = Object.fromEntries(fills.map((f) => [f.name, f]));
    expect(by['Gauteng']?.shade).toBe(4);
    expect(by['Western Cape']?.shade).toBe(2);
    expect(by['Limpopo']?.shade).toBe(1);
    expect(by['Free State']).toMatchObject({ value: null, shade: 0 });
    expect(by['Mpumalanga']).toMatchObject({ value: null, shade: 0 });
    expect(provinceLabel(by['Free State'] ?? fills[0] ?? ({} as never), 10)).toBe(
      'Free State: fewer than 10 or not known'
    );
  });
});
