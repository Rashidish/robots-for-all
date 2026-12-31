// The province map on Reports → Where active users are (impact reporting IR-35, IR-7b2b1): South
// Africa's nine provinces shaded by active users in the month. The figures come from place_cells
// split by region only, so the minimum group and the merging into "other" already apply: a
// province merged into "other" or under the minimum shows as "fewer than <min>", never a number.
import type { PlaceCell } from './places';
import { ZA_PROVINCES } from '../../../../packages/places/src/provinces';

export interface ProvinceFill {
  code: string;
  name: string;
  d: string;
  /** The province's count, or null when it is under the minimum or merged into "other". */
  value: number | null;
  /** 0 for no figure; 1 to 4 from lightest to darkest, by share of the largest province. */
  shade: 0 | 1 | 2 | 3 | 4;
}

/** Each province with its figure and shade from region-split cells. */
export function provinceFills(rows: readonly PlaceCell[]): ProvinceFill[] {
  const byName = new Map<string, number>();
  for (const r of rows) {
    const name = r.cell.region;
    if (!name || name === 'other' || r.suppressed || r.value === null) continue;
    byName.set(name, r.value);
  }
  const max = Math.max(0, ...byName.values());
  return ZA_PROVINCES.map((p) => {
    const value = byName.get(p.name) ?? null;
    const shade =
      value === null || max === 0
        ? 0
        : (Math.min(4, Math.max(1, Math.ceil((value / max) * 4))) as 1 | 2 | 3 | 4);
    return { ...p, value, shade };
  });
}

/** The words for a province on the map (its title and the list under it). */
export function provinceLabel(p: ProvinceFill, min: number): string {
  return `${p.name}: ${p.value === null ? `fewer than ${min} or not known` : p.value.toLocaleString('en-ZA')}`;
}
