// Junior pictures (spec FR-1): inline SVG paths on a 24×24 grid, no words, so they work in every
// language and add almost nothing to download. A repeat shows its number only, under its card.
import type { Block } from '../../../../packages/sim/src/junior';

export const BLOCK_ICON: Record<Exclude<Block, 'x2' | 'x3' | 'x4' | 'x5'>, string> = {
  // Grade 2 (FR-13): a hop over a bump; rule cards show the yellow tile and the turn.
  jump: 'M2.5 18.5h6v3h-6zM15.5 18.5h6v3h-6zM5 15.5C5.5 8 9 4 12 4s6.5 4 7 11.5l2.5-2.5 1.5 1.5-5 5-5-5 1.5-1.5 2.5 2.5C16.5 9 14 6.5 12 6.5S7.5 9 7.5 15.5z',
  when_left:
    'M13 12h9v9h-9zM10.5 3L4 8.5l6.5 5.5v-3.6c2.6 0 4 .8 4.5 1.6h3c-.6-3.4-3.6-5.3-7.5-5.5z',
  when_right:
    'M2 12h9v9H2zM13.5 3L20 8.5 13.5 14v-3.6c-2.6 0-4 .8-4.5 1.6H6c.6-3.4 3.6-5.3 7.5-5.5z',
  // Like classroom floor robots: forward is "up", because turns turn the robot itself.
  forward: 'M12 2.5l7.5 8.5h-5v10.5h-5V11h-5z',
  back: 'M12 21.5l-7.5-8.5h5V2.5h5V13h5z',
  left: 'M9.5 3L3 8.5l6.5 5.5v-3.6c4.6 0 7.6 2 8.6 7.1.5-6.4-3.2-10.6-8.6-11.1z',
  right: 'M14.5 3L21 8.5 14.5 14v-3.6c-4.6 0-7.6 2-8.6 7.1-.5-6.4 3.2-10.6 8.6-11.1z',
  around: 'M6.5 21.5V9a5.5 5.5 0 0 1 11 0v3.5H21l-6 7-6-7h3.5V9a1 1 0 0 0-2 0v12.5z',
  // Direction arrows (CAPS Grades R–1): the robot turns itself to face the arrow, then moves.
  north: 'M12 2.5L19.5 11H14.5V21.5H9.5V11H4.5Z',
  east: 'M21.5 12L13 19.5V14.5H2.5V9.5H13V4.5Z',
  south: 'M12 21.5L4.5 13H9.5V2.5H14.5V13H19.5Z',
  west: 'M2.5 12L11 4.5V9.5H21.5V14.5H11V19.5Z',
  wait: 'M6 2.5h12v2.5l-4.5 7 4.5 7v2.5H6V19l4.5-7L6 5z',
  beep: 'M12 2.5a6.5 6.5 0 0 0-6.5 6.5v4.5L3.5 17h17l-2-3.5V9A6.5 6.5 0 0 0 12 2.5zM9.5 18.5a2.5 2.5 0 0 0 5 0z',
  light: 'M12 21l-8.2-8.2a5.2 5.2 0 0 1 8.2-6.3 5.2 5.2 0 0 1 8.2 6.3z',
  stop: 'M5.5 5.5h13v13h-13z'
};
export const START_ICON = 'M5 2.5v19h2.5v-7.5h11l-3-4.25 3-4.25h-11V2.5z';
export const CLEAR_ICON = 'M7 4V2.5h10V4h4.5v2.5h-19V4zM4.5 8h15l-1.2 13.5H5.7z';
export const UNDO_ICON =
  'M8.5 5H21v14H8.5L2 12zM11.6 8.6l-1.4 1.4 2 2-2 2 1.4 1.4 2-2 2 2 1.4-1.4-2-2 2-2-1.4-1.4-2 2z';
export const BIG_ICON =
  'M3 3h7v2.5H5.5V10H3zM14 3h7v7h-2.5V5.5H14zM3 14h2.5v4.5H10V21H3zM18.5 14H21v7h-7v-2.5h4.5z';
/** Pairs mode: two children side by side. */
export const PAIRS_ICON =
  'M7.5 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM16.5 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM2 20c0-4.5 2.5-8 5.5-8s5.5 3.5 5.5 8zM11 20c.2-4.5 2.6-8 5.5-8s5.5 3.5 5.5 8z';
/** Junior stories: save on the phone, and a new empty story. */
export const SAVE_ICON = 'M4 3h13l3 3v15H4zM7 3v6h9V3zM7 13h10v6H7z';
export const NEW_ICON = 'M10.5 4h3v6.5H20v3h-6.5V20h-3v-6.5H4v-3h6.5z';
export const PLAY_ICON = 'M7 4l13 8-13 8z';
export const SPEAK_ICON = 'M3 9h4l5-4.5v15L7 15H3zM15.5 8.5a5 5 0 0 1 0 7M17.5 5.5a9 9 0 0 1 0 13';
export const STAR_ICON =
  'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z';
export const ROCK_ICON = 'M4 17l2.5-7 5-3.5 5 2 3.5 5.5L18 18.5H6z';
/** Board features (FR-13): a thing to collect, fire (a no-go square) and a log to jump. */
export const COLLECT_ICON =
  'M12 6a6 6 0 1 0 0 12 6 6 0 1 0 0-12zM12 2.5l1.5 3h-3zM12 21.5l-1.5-3h3zM2.5 12l3-1.5v3zM21.5 12l-3 1.5v-3z';
export const FIRE_ICON =
  'M12 2.5c1 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.2-4 2.3-5 .2 1.8 1 3 2.2 3.5-.6-3.5.2-6.8 1-9.5z';
export const LOG_ICON =
  'M3 9h16a2.5 3 0 0 1 0 6H3a2.5 3 0 0 1 0-6zM19 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3z';

/** What the robot is and where it is going, per mission theme. */
export const THEME: Record<
  'rhino-water' | 'bee-flower' | 'bus-school',
  { robot: string; robotColour: string; target: string; targetColour: string }
> = {
  'rhino-water': {
    // A rhino from the side, horn forward (the robot turns to face its heading).
    robot:
      'M3 15.5c0-3.6 3-6 7-6h4.5l2.5-2.5 1 2.2 3 .8-1 3.5-1.5.8V17h-2.5v-2.5h-6V17H7.5v-2.5L5 15.5z',
    robotColour: '#5b6b7a',
    target: 'M12 2.5S5.5 10 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10 12 2.5 12 2.5z',
    targetColour: '#1f78c8'
  },
  'bee-flower': {
    robot: 'M12 6.5a5.5 5 0 1 0 0 10 5.5 5 0 1 0 0-10zM9 7.5 6 3.5M15 7.5l3-4M9 11.5h6M9 14h6',
    robotColour: '#b8860b',
    target:
      'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM12 2.5a3 3 0 0 1 0 6 3 3 0 0 1 0-6zM12 15.5a3 3 0 0 1 0 6 3 3 0 0 1 0-6zM2.5 12a3 3 0 0 1 6 0 3 3 0 0 1-6 0zM15.5 12a3 3 0 0 1 6 0 3 3 0 0 1-6 0z',
    targetColour: '#c2185b'
  },
  'bus-school': {
    robot:
      'M4 5.5h16v11H4zM6 8h5v3.5H6zM13 8h5v3.5h-5zM7.5 16.5a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 1 0 0-3.6zM16.5 16.5a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 1 0 0-3.6z',
    robotColour: '#0d6477',
    target: 'M12 2.5l9 7H3zM5 10.5h14v10H5zM10 14h4v6.5h-4z',
    targetColour: '#7a3fc2'
  }
};

/** Block colours: one colour per kind of block, the same in the arrow cards (step 2). */
export const BLOCK_COLOUR: Record<string, string> = {
  start: '#2e7d32',
  forward: '#1c5fb8',
  back: '#1c5fb8',
  left: '#6a35b0',
  right: '#6a35b0',
  around: '#6a35b0',
  north: '#1c5fb8',
  east: '#1c5fb8',
  south: '#1c5fb8',
  west: '#1c5fb8',
  repeat: '#f7c11a', // brand gold, with a gold-ink picture (owner, 2026-12-07)
  wait: '#5d6b75',
  beep: '#ad1457',
  light: '#ad1457',
  stop: '#c62828',
  jump: '#1c5fb8',
  // Rule cards: gold ink, so white pictures keep their contrast.
  when_left: '#3b2e05',
  when_right: '#3b2e05'
};
export const colourOf = (b: Block | 'start'): string =>
  BLOCK_COLOUR[b.startsWith('x') ? 'repeat' : b] ?? '#333';
/** The picture's colour on a card: gold ink on gold (brand §2), white on every other card. */
export const inkOn = (colour: string): string =>
  colour.toLowerCase() === '#f7c11a' ? '#3b2e05' : '#fff';
/** A card's style: its colour and its picture's colour. */
export const cardStyle = (b: Block | 'start'): string =>
  `--c:${colourOf(b)};--on:${inkOn(colourOf(b))}`;

/** Story cards (spec S-2) that Junior's blocks don't have; the moves, jump and wait are Junior's. */
export const STORY_CARD_ICON: Partial<Record<string, string>> = {
  grow: 'M3 16h5v5H3zM10 3h11v11H10z',
  shrink: 'M3 10h11v11H3zM16 3h5v5h-5z',
  show: 'M2 12c3-4.5 6.5-6.5 10-6.5s7 2 10 6.5c-3 4.5-6.5 6.5-10 6.5S5 16.5 2 12zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7z',
  hide: 'M2 9.5c3 4 6.5 6 10 6s7-2 10-6l1.5 1.4a14 14 0 0 1-3.3 3.4l1.9 2.9-1.7 1.1-2-3a11 11 0 0 1-3.4 1.2V20h-2v-3.4h-2V20h-2v-3.5a11 11 0 0 1-3.4-1.2l-2 3-1.7-1.1 1.9-2.9A14 14 0 0 1 .5 10.9z',
  sound: 'M9 3h11v13.5a3 3 0 1 1-2-2.8V7h-7v11.5a3 3 0 1 1-2-2.8z',
  speak: 'M3 4h18v12H10l-5 4v-4H3z'
};
