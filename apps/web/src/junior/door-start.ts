// The picture door to Junior (junior-tab JT-13) on the home and Lessons pages: it says "Junior"
// on the first tap and opens on the second, like the Junior tiles (tap-tiles.ts).
import { tapTiles } from './tap-tiles';

for (const door of document.querySelectorAll<HTMLElement>('[data-junior-door]')) tapTiles(door);
