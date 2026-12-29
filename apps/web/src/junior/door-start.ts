// The picture door to Junior (junior-tab JT-13) on the home and Lessons pages: it says "Junior"
// on the first tap and opens on the second, like the Junior tiles (tap-tiles.ts). Mpho's entrance
// plays once per session when the door comes into view (JR-ART, door-entrance.ts).
import { doorEntrance } from './door-entrance';
import { tapTiles } from './tap-tiles';

for (const door of document.querySelectorAll<HTMLElement>('[data-junior-door]')) {
  tapTiles(door);
  const link = door.querySelector<HTMLElement>('.junior-door');
  if (link) doorEntrance(link);
}
