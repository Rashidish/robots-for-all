// The Foundation console's map of where its members are (impact reporting IR-35, IR-7b2b2b2): South
// Africa's provinces as outlines and the foundation's centres' suburbs as points at each suburb's
// centre, from the same built-in places table as the back office (packages/places). The cells come
// from foundation_place_cells, so the minimum group of 10 and the merging into "other" already
// apply: only a suburb that shows a figure gets a point, never one under 10 or "other".
//
// This module and the table (about 100 KB compressed) are loaded only when an admin opens the map:
// their own chunk, `zaplaces` (astro.config.ts), left out of the service worker's install download.
import {
  mapPoints,
  type MapPoint,
  type PlaceCellLike
} from '../../../../packages/places/src/points';
import { ZA_PLACES_CREDIT } from '../../../../packages/places/src/places';
import { ZA_PROVINCES, ZA_VIEWBOX } from '../../../../packages/places/src/provinces';

export interface FoundationMap {
  viewBox: string;
  provinces: { code: string; d: string }[];
  points: MapPoint[];
  credit: string;
}

/** The map for one month's cells: every province outline and the suburbs with a figure. */
export function foundationMap(cells: readonly PlaceCellLike[]): FoundationMap {
  return {
    viewBox: ZA_VIEWBOX,
    provinces: ZA_PROVINCES.map(({ code, d }) => ({ code, d })),
    points: mapPoints(cells),
    credit: ZA_PLACES_CREDIT
  };
}

/** The words for a point, from the console's labels ({place}, {n}; a note when not drawn exactly). */
export function pointWords(p: MapPoint, t: (key: string) => string): string {
  const place = [p.suburb, p.city, p.province].filter(Boolean).join(', ');
  const words = t('foundation_places_point')
    .replace('{place}', place)
    .replace('{n}', p.value.toLocaleString('en-ZA'));
  if (p.spot === null) return `${words} ${t('foundation_places_not_on_map')}`;
  if (p.spot.at === 'city') return `${words} ${t('foundation_places_at_city')}`;
  return words;
}
