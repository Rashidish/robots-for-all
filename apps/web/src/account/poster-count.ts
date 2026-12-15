// Badge posters in paper use (badge wall spec BW-7, paper use PU-1): printing a child's poster or a
// class poster adds one anonymous print event, signed out like every counted print, while the
// counting switch is on. The item names the kind of poster only, never the class or the child.
// A poster is one page: an A4 poster counts as one A4 sheet, an A3 poster as two.
import { countingOn } from '../impact/school-prints';
import { queuePrint, sendQueue, today } from '../impact/prints';

export type PosterItem = 'badge-wall' | 'class-badge-wall';

export const posterSheets = (size: 'A4' | 'A3'): number => (size === 'A3' ? 2 : 1);

export function countPoster(item: PosterItem, size: 'A4' | 'A3'): void {
  if (!countingOn()) return;
  let store: Storage;
  try {
    store = window.localStorage;
  } catch {
    return; // Blocked storage: not counted.
  }
  queuePrint(store, {
    item,
    kind: 'badge_poster',
    language: document.documentElement.lang || 'en',
    grades: [],
    day: today(),
    sheets: posterSheets(size),
    copies: 1
  });
  if (navigator.onLine) void sendQueue(store, (...a) => fetch(...a));
}
