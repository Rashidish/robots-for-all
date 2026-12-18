// The Junior tab (junior-tab spec JT-1, JT-3, JT-4): six picture tiles on /junior/, each
// opening one kind of Junior item. Items stay where they are stored (lessons of phase 0, Junior
// missions, Retell stories, Junior part cards, Cyber's Book 1 picture story, Junior badges); the
// tab only counts them from their marks, so nothing is copied. Browser-safe: no content imports.
import type { IconName } from '../brand-icons';

export const JUNIOR_TILES = ['code', 'stories', 'build', 'parts', 'safe', 'badges'] as const;
export type JuniorTileId = (typeof JUNIOR_TILES)[number];

export interface JuniorTile {
  id: JuniorTileId;
  icon: IconName;
  /** Where the tile opens, before the page's language is added. */
  href: string;
  /** How many Junior items the tile holds (0: the tile's page says they are coming). */
  count: number;
}

const ICONS: Record<JuniorTileId, IconName> = {
  code: 'code',
  stories: 'stories',
  build: 'build',
  parts: 'parts',
  safe: 'stay safe',
  badges: 'badges'
};

/**
 * Where each tile opens: every page lives under /junior/ (JT-a2 moved the editor, stories and part
 * cards there from /code/junior/, which redirects).
 */
const HREFS: Record<JuniorTileId, string> = {
  code: '/junior/code/',
  stories: '/junior/stories/',
  build: '/junior/build/',
  parts: '/junior/parts/',
  safe: '/junior/safe/',
  badges: '/junior/badges/'
};

/** The six tiles in the spec's order (JT-4). Stories hides with its own switch. */
export function juniorTiles(
  counts: Readonly<Record<JuniorTileId, number>>,
  storiesOn: boolean
): JuniorTile[] {
  return JUNIOR_TILES.filter((id) => id !== 'stories' || storiesOn).map((id) => ({
    id,
    icon: ICONS[id],
    href: HREFS[id],
    count: counts[id]
  }));
}

/** A lesson is Junior when it is phase 0 (CLAUDE.md §6): the mark the Build tile reads. */
export const isJuniorLesson = (lesson: { phase: number }): boolean => lesson.phase === 0;

/**
 * Tap once to hear a tile's name, again to open it (JT-4). A keyboard or screen reader opens at
 * once (`fromKeyboard`), and so does a phone that can say nothing (`canSpeak` false).
 */
export function tapAction(
  armed: string | null,
  tile: string,
  fromKeyboard: boolean,
  canSpeak: boolean
): 'open' | 'speak' {
  if (fromKeyboard || !canSpeak || armed === tile) return 'open';
  return 'speak';
}

/** How long a tile stays ready to open after it spoke, and how long a press opens it at once. */
export const ARMED_MS = 5000;
export const LONG_PRESS_MS = 600;

/**
 * How long a grown-up holds the *For grown-ups* button before it opens (JT-6, signed out: "ask a
 * grown-up" hold-to-open). Long enough that a quick tap from a child does nothing.
 */
export const GATE_MS = 2000;
