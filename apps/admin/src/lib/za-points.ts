// Map points on Reports → Where active users are (impact reporting IR-35, IR-7b2b2): the finding of a
// suburb's centre lives in packages/places (shared with the Foundation console, IR-7b2b2b2); the
// back office's own words for a point stay here.
import type { MapPoint } from '../../../../packages/places/src/points';
export { mapPoints, placeKey, placeSpot } from '../../../../packages/places/src/points';
export type { MapPoint, PlaceSpot } from '../../../../packages/places/src/points';

/** The words for a point on the map and in the list under it. */
export function pointLabel(p: MapPoint): string {
  const where = [p.suburb, p.city, p.province].filter(Boolean).join(', ');
  const note =
    p.spot === null
      ? ' (not in the places table, so not on the map)'
      : p.spot.at === 'city'
        ? " (suburb not in the places table: drawn at the city's centre)"
        : '';
  return `${where}: ${p.value.toLocaleString('en-ZA')}${note}`;
}
