// The bonus stop on a real board (docs/specs/nuggets.md NG-14, NG-15): a level's program sent to
// the micro:bit version of Mpho. The program sent is the one run on screen, with the maze or the
// posts on screen written into its MAZE or POSTS line, so the course laid out on the floor matches.
// Whether Mpho did it is the learner's own say, kept on this phone (NG-2); it never opens or
// closes anything (NG-5).
import { type MazeShape, withGivenMap } from './given-map';
import { withGivenPosts } from './given-posts';

/** The program as it runs: the maze or the posts shown written in, when the Nugget gives them. */
export function withGiven(
  python: string,
  link: { givenMap?: boolean; givenPosts?: boolean } | null,
  shown: { maze: MazeShape | null; posts: readonly number[] | null }
): string {
  if (link?.givenMap) return withGivenMap(python, shown.maze);
  if (link?.givenPosts) return withGivenPosts(python, shown.posts);
  return python;
}

export const BOARD_KEY = 'rfa-nugget-board';

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** More Nuggets than there will ever be: a broken store can't grow without end. */
const MAX = 500;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The Nuggets whose program Mpho ran on a real board, by this phone's say; anything broken is left out. */
export function readBoardDone(storage: Store | null): string[] {
  try {
    const raw = storage?.getItem(BOARD_KEY);
    const all: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(all)) return [];
    return [
      ...new Set(all.filter((id): id is string => typeof id === 'string' && ID.test(id)))
    ].slice(0, MAX);
  } catch {
    return [];
  }
}

/** Notes that Mpho did this Nugget on a real board. Returns the list kept. */
export function markBoardDone(storage: Store | null, id: string): string[] {
  const done = readBoardDone(storage);
  if (!ID.test(id) || done.includes(id)) return done;
  const next = [...done, id].slice(0, MAX);
  try {
    storage?.setItem(BOARD_KEY, JSON.stringify(next));
  } catch {
    // A full or blocked store: the tick shows until the page closes.
  }
  return next;
}
