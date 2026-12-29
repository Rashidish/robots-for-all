// Bona on her own, with the shared entrance (CHAR-ENT, docs/design/junior-door-art.md §2), for
// Svelte islands: Bona's tips in the code editor and a badge just earned. Her lines draw, colour
// fills, then she blinks; once per session for each place, only in view (entrance.ts). Use it as
// `<span class="char-ent seen" aria-hidden="true" use:entrance={'place'}>{@html BONA}</span>`.
// A plain action, not a component, so it stays in this small chunk (no Svelte code here).
import bona from '../junior/bona.svg?raw';
import { characterEntrance } from './entrance';
import '../styles/character-entrance.css';

/** Bona's picture: our own art file, without words. */
export const BONA: string = bona;

/** The Svelte action: starts the entrance for this place on the picture's wrapper. */
export function entrance(node: HTMLElement, place: string): void {
  node.dataset['charEnt'] = place;
  characterEntrance(node, place);
}
