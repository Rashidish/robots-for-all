import { describe, expect, it } from 'vitest';
import { mapPoints, pointLabel } from './za-points';

describe("the back office's words for a map point (IR-7b2b2)", () => {
  it('names the suburb, city and province with the figure', () => {
    const [p] = mapPoints([
      {
        cell: { region: 'Gauteng', city: 'Johannesburg', suburb: 'Soweto' },
        value: 40,
        suppressed: false
      }
    ]);
    expect(pointLabel(p ?? ({} as never))).toBe('Soweto, Johannesburg, Gauteng: 40');
  });

  it('says when a place could not be drawn', () => {
    const [p] = mapPoints([
      {
        cell: { region: 'Gauteng', city: 'Nowhere Town', suburb: 'Nowhere' },
        value: 11,
        suppressed: false
      }
    ]);
    expect(pointLabel(p ?? ({} as never))).toContain('not on the map');
  });
});
