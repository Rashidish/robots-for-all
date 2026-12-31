import { describe, expect, it } from 'vitest';
import { ZA_PLACE_PROVINCES, ZA_PLACES, ZA_PLACES_CREDIT } from './za-places';
import { ZA_PROVINCES, ZA_VIEWBOX } from './za-provinces';
import { mapPoints, placeKey, placeSpot, pointLabel } from './za-points';

describe('the places table (IR-7b2b2)', () => {
  it('names the nine provinces as the map does, credits GeoNames, and stays on the map', () => {
    expect([...ZA_PLACE_PROVINCES].sort()).toEqual(ZA_PROVINCES.map((p) => p.name).sort());
    expect(ZA_PLACES_CREDIT).toContain('GeoNames');
    const [, , w, h] = ZA_VIEWBOX.split(' ').map(Number);
    const lines = ZA_PLACES.trim().split('\n');
    expect(lines.length).toBeGreaterThan(10_000);
    for (const line of lines) {
      const [p, name, x, y] = line.split('|');
      expect(Number(p)).toBeLessThan(9);
      expect(name).toBe(placeKey(name ?? ''));
      expect(Number(x)).toBeGreaterThanOrEqual(0);
      expect(Number(x)).toBeLessThanOrEqual(w ?? 0);
      expect(Number(y)).toBeGreaterThanOrEqual(0);
      expect(Number(y)).toBeLessThanOrEqual(h ?? 0);
    }
  });

  it('reads names however they are typed', () => {
    expect(placeKey("  Mitchell's Plain ")).toBe('mitchells plain');
    expect(placeKey('Gordon’s Bay')).toBe('gordons bay');
    expect(placeKey('Sandton/Bryanston')).toBe('sandton bryanston');
  });
});

describe('where a suburb goes (IR-7b2b2)', () => {
  it('puts a suburb at its centre, near its city when the name is in more than one place', () => {
    const s = placeSpot('Western Cape', 'Cape Town', 'Rondebosch');
    expect(s?.at).toBe('suburb');
    const city = placeSpot('Western Cape', null, 'Cape Town');
    expect(Math.hypot((s?.x ?? 0) - (city?.x ?? 0), (s?.y ?? 0) - (city?.y ?? 0))).toBeLessThan(10);
  });

  it("falls back to the city's centre, and to nothing when neither is known", () => {
    expect(placeSpot('Gauteng', 'Johannesburg', 'Not A Real Suburb')?.at).toBe('city');
    expect(placeSpot('Gauteng', 'Nowhere Town', 'Not A Real Suburb')).toBeNull();
  });

  it('takes a section of a suburb when only sections are listed (Umlazi)', () => {
    expect(placeSpot('KwaZulu-Natal', 'Durban', 'Umlazi')?.at).toBe('suburb');
  });

  it('never looks in another province', () => {
    expect(placeSpot('Limpopo', null, 'Rondebosch')).toBeNull();
  });
});

describe('map points (IR-7b2b2)', () => {
  it('draws only suburbs with a figure, largest first, sized by share', () => {
    const pts = mapPoints([
      {
        cell: { region: 'Gauteng', city: 'Johannesburg', suburb: 'Soweto' },
        value: 40,
        suppressed: false
      },
      {
        cell: { region: 'Western Cape', city: 'Cape Town', suburb: 'Khayelitsha' },
        value: 10,
        suppressed: false
      },
      {
        cell: { region: 'Gauteng', city: 'Johannesburg', suburb: 'Sandton' },
        value: null,
        suppressed: true
      },
      { cell: { region: 'other', city: 'other', suburb: 'other' }, value: 25, suppressed: false },
      {
        cell: { region: 'Gauteng', city: 'Pretoria', suburb: 'other' },
        value: 12,
        suppressed: false
      }
    ]);
    expect(pts.map((p) => p.suburb)).toEqual(['Soweto', 'Khayelitsha']);
    expect(pts[0]?.r).toBe(10);
    expect(pts[1]?.r).toBe(6.5);
    expect(pts.every((p) => p.spot?.at === 'suburb')).toBe(true);
    expect(pointLabel(pts[0] ?? ({} as never))).toBe('Soweto, Johannesburg, Gauteng: 40');
  });

  it('says when a place could not be drawn', () => {
    const [p] = mapPoints([
      {
        cell: { region: 'Gauteng', city: 'Nowhere Town', suburb: 'Nowhere' },
        value: 11,
        suppressed: false
      }
    ]);
    expect(p?.spot).toBeNull();
    expect(pointLabel(p ?? ({} as never))).toContain('not on the map');
  });
});
