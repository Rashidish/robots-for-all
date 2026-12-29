// The Junior home's tiles (junior-tab JT-4): tap once to hear the tile's name, tap again (or
// hold) to open it (tap-tiles.ts).
import { tapTiles } from './tap-tiles';

const home = document.querySelector<HTMLElement>('[data-junior-home]');
if (home) tapTiles(home);
