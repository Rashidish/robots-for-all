// The picture door to Junior (junior-tab JT-13) on the home and Lessons pages: it says "Junior"
// on the first tap and opens on the second, like the Junior tiles (tap-tiles.ts). Mpho's entrance
// is the shared one (CHAR-ENT, character/start.ts, loaded by CharacterEntrance).
import { tapTiles } from './tap-tiles';

for (const door of document.querySelectorAll<HTMLElement>('[data-junior-door]')) tapTiles(door);
