// Map points (impact reporting IR-35): the suburbs of schools, clubs and foundation centres with
// active users, each drawn at the suburb's centre from the built-in places table (GeoNames,
// places.ts), never at the site. Used by the back office's Where active users are (IR-7b2b2) and the
// Foundation console's Where your members are (IR-7b2b2b2). The figures come from place_cells or
// foundation_place_cells split by province, city and suburb, so the minimum group and the merging
// into "other" already apply: only suburbs that show a figure get a point. Nothing is looked up
// outside our own code. Words are left to the caller (the back office in English, the site by i18n).
import { ZA_PLACE_PROVINCES, ZA_PLACES } from './places';

/** One cell of a place report, as place_cells and foundation_place_cells give it. */
export interface PlaceCellLike {
  cell: { region?: string | null; city?: string | null; suburb?: string | null };
  value: number | null;
  suppressed: boolean;
}

interface Spot {
  x: number;
  y: number;
}

/** Lower case, no accents, apostrophes dropped, other punctuation as spaces (as the table has it). */
export function placeKey(name: string): string {
  const t = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['\u2019]/g, '');
  return t
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

let index: Map<string, Spot[]> | null = null;
function table(): Map<string, Spot[]> {
  if (index) return index;
  index = new Map();
  for (const line of ZA_PLACES.split('\n')) {
    const [p, name, x, y] = line.split('|');
    if (!p || !name || !x || !y) continue;
    const province = ZA_PLACE_PROVINCES[Number(p)];
    if (!province) continue;
    const key = `${province}|${name}`;
    const list = index.get(key) ?? [];
    list.push({ x: Number(x), y: Number(y) });
    index.set(key, list);
  }
  return index;
}

/** Places of this name in the province, best first; or, with none, those whose name starts with it. */
function find(province: string, name: string): Spot[] {
  const key = placeKey(name);
  if (!key) return [];
  const t = table();
  const exact = t.get(`${province}|${key}`);
  if (exact) return exact;
  const out: Spot[] = [];
  const prefix = `${province}|${key} `;
  for (const [k, v] of t) if (k.startsWith(prefix)) out.push(...v);
  return out;
}

const nearest = (list: Spot[], to: Spot | undefined): Spot | undefined =>
  to
    ? list.reduce<Spot | undefined>(
        (best, s) =>
          !best || Math.hypot(s.x - to.x, s.y - to.y) < Math.hypot(best.x - to.x, best.y - to.y)
            ? s
            : best,
        undefined
      )
    : list[0];

export interface PlaceSpot extends Spot {
  /** 'suburb' at the suburb's centre; 'city' when only the city was found (its centre). */
  at: 'suburb' | 'city';
}

/** Where a site's suburb goes on the map, or null when neither it nor its city is in the table. */
export function placeSpot(province: string, city: string | null, suburb: string): PlaceSpot | null {
  const cityAt = city ? nearest(find(province, city), undefined) : undefined;
  const sub = nearest(find(province, suburb), cityAt);
  // A suburb of the same name far from the city (over about 60 km) is another place.
  if (sub && (!cityAt || Math.hypot(sub.x - cityAt.x, sub.y - cityAt.y) < 30)) {
    return { ...sub, at: 'suburb' };
  }
  return cityAt ? { ...cityAt, at: 'city' } : null;
}

export interface MapPoint {
  province: string;
  city: string | null;
  suburb: string;
  value: number;
  /** Null when the place isn't in the table: listed in words, not drawn. */
  spot: PlaceSpot | null;
  /** The circle's radius on the map, by share of the largest point. */
  r: number;
}

/** Points from cells split by region, city and suburb: only those showing a figure. */
export function mapPoints(rows: readonly PlaceCellLike[]): MapPoint[] {
  const shown = rows.filter(
    (r) =>
      !r.suppressed &&
      r.value !== null &&
      r.cell.region &&
      r.cell.region !== 'other' &&
      r.cell.suburb &&
      r.cell.suburb !== 'other'
  );
  const max = Math.max(1, ...shown.map((r) => r.value ?? 0));
  return shown
    .map((r) => {
      const province = r.cell.region ?? '';
      const city = r.cell.city && r.cell.city !== 'other' ? r.cell.city : null;
      const suburb = r.cell.suburb ?? '';
      const value = r.value ?? 0;
      return {
        province,
        city,
        suburb,
        value,
        spot: placeSpot(province, city, suburb),
        r: Math.round((3 + 7 * Math.sqrt(value / max)) * 10) / 10
      };
    })
    .sort((a, b) => b.value - a.value);
}
