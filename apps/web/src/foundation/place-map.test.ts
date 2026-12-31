import { describe, expect, it } from 'vitest';
import { foundationMap, pointWords } from './place-map';

const words: Record<string, string> = {
  foundation_places_point: '{place}: {n}',
  foundation_places_not_on_map: '(not on the map)',
  foundation_places_at_city: "(at the city's centre)"
};
const t = (k: string) => words[k] ?? k;

describe("the Foundation console's map (IR-7b2b2b2)", () => {
  it('draws the nine provinces and only suburbs that show a figure', () => {
    const map = foundationMap([
      {
        cell: { region: 'Western Cape', city: 'Cape Town', suburb: 'Khayelitsha' },
        value: 14,
        suppressed: false
      },
      {
        cell: { region: 'Gauteng', city: 'Johannesburg', suburb: 'Soweto' },
        value: null,
        suppressed: true
      },
      { cell: { region: null, city: null, suburb: 'other' }, value: 12, suppressed: false }
    ]);
    expect(map.provinces).toHaveLength(9);
    expect(map.points.map((p) => p.suburb)).toEqual(['Khayelitsha']);
    expect(map.points[0]?.spot?.at).toBe('suburb');
    expect(map.credit).toContain('GeoNames');
    expect(pointWords(map.points[0] ?? ({} as never), t)).toBe(
      'Khayelitsha, Cape Town, Western Cape: 14'
    );
  });

  it("says when a suburb is drawn at its city's centre, or not drawn", () => {
    const map = foundationMap([
      {
        cell: { region: 'Gauteng', city: 'Johannesburg', suburb: 'Not A Real Suburb' },
        value: 20,
        suppressed: false
      },
      {
        cell: { region: 'Gauteng', city: 'Nowhere Town', suburb: 'Nowhere' },
        value: 11,
        suppressed: false
      }
    ]);
    const [city, none] = map.points;
    expect(pointWords(city ?? ({} as never), t)).toContain("city's centre");
    expect(none?.spot).toBeNull();
    expect(pointWords(none ?? ({} as never), t)).toContain('not on the map');
  });
});
