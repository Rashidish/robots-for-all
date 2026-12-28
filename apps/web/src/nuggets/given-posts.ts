// The posts given in the program (nuggets NG-14, sorting): a sorting level gives the robot a
// number for each post in its row, left to right, and Mpho must stop at the posts from the
// smallest number to the biggest. The world says the order (its goal: the posts to visit, then
// the one to stop in); the numbers are worked out from it, so the same program has to sort on
// every map (NG-3): nothing about the order is typed by hand. The starting program has a line
// `POSTS = []`; just before each run on screen the editor fills it with the numbers of the world
// shown. No new robot call (ADR-0008): the robot still drives with its motors.

/** What a sorting world needs: its areas and its goal (a built world or its JSON file). */
export interface PostsWorld {
  areas?: readonly { id?: string; x: number }[];
  goal?: { visit?: readonly string[]; reach?: string; stopInside?: string } | null;
}

/** The posts in the order Mpho must stop at them: the goal's visits, then where it stops. */
function goalOrder(world: PostsWorld): string[] | null {
  const g = world.goal;
  if (!g || g.stopInside === undefined || g.reach !== undefined) return null;
  return [...(g.visit ?? []), g.stopInside];
}

/**
 * The numbers on the posts, left to right, or null when the world isn't a sorting world (every
 * area a post in its goal, each once, at least three). Smaller numbers come first in the goal; the
 * numbers are steps of ten with a little more added, so they don't simply count 1, 2, 3.
 */
export function givenPosts(world: PostsWorld): number[] | null {
  const order = goalOrder(world);
  if (!order || order.length < 3 || new Set(order).size !== order.length) return null;
  const areas = world.areas ?? [];
  if (areas.length !== order.length) return null;
  const posts = [...areas].sort((a, b) => a.x - b.x);
  if (!posts.every((a) => a.id !== undefined && order.includes(a.id))) return null;
  return posts.map((a, i) => 10 * (order.indexOf(a.id ?? '') + 1) + ((i * 7) % 9));
}

/** The line the numbers go in: `POSTS =` at the start of a line, whatever follows it. */
export const POSTS_LINE = /^POSTS[ \t]*=.*$/m;

/** The program with the numbers written into its POSTS line (unchanged when it has none). */
export function withGivenPosts(python: string, posts: readonly number[] | null): string {
  if (!posts || !POSTS_LINE.test(python)) return python;
  return python.replace(POSTS_LINE, () => `POSTS = [${posts.join(', ')}]`);
}
