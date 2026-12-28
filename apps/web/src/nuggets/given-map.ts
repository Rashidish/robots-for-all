// The map given in the program (nuggets NG-14, owner 2026-12-27): a pathfinding level gives the
// robot the maze it is about to drive, so the learner can search it (breadth-first search) before
// moving. The starting program has a line `MAZE = []`; just before each run on screen the editor
// fills that line with the maze shown, one string per row: "#" a wall, "." open, "S" the start
// (top left) and "F" the finish (bottom right). A maze square is two characters apart, so the
// same program has to work on every map (NG-3): nothing about the route is typed by hand. No new
// robot call (ADR-0008): the robot still drives with motor, whisker and line.
import { generateMaze, isOpenEast, isOpenSouth } from '../../../../packages/sim/src/index';

/** The maze a world is built from (its size and number). */
export interface MazeShape {
  size: number;
  seed: number;
}

/** The maze as rows of characters, (2 × size + 1) by (2 × size + 1). */
export function mazeRows(shape: MazeShape): string[] {
  const m = generateMaze(shape.seed, shape.size);
  const n = m.size;
  const grid = Array.from({ length: 2 * n + 1 }, () => Array<string>(2 * n + 1).fill('#'));
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const row = grid[2 * r + 1] as string[];
      row[2 * c + 1] = '.';
      if (isOpenEast(m, c, r)) row[2 * c + 2] = '.';
      if (isOpenSouth(m, c, r)) (grid[2 * r + 2] as string[])[2 * c + 1] = '.';
    }
  (grid[1] as string[])[1] = 'S';
  (grid[2 * n - 1] as string[])[2 * n - 1] = 'F';
  return grid.map((row) => row.join(''));
}

/** The line the map goes in: `MAZE =` at the start of a line, whatever follows it. */
export const MAP_LINE = /^MAZE[ \t]*=.*$/m;

/** The program with the maze written into its MAZE line (unchanged when it has none). */
export function withGivenMap(python: string, shape: MazeShape | null): string {
  if (!shape || !MAP_LINE.test(python)) return python;
  const rows = mazeRows(shape)
    .map((r) => JSON.stringify(r))
    .join(', ');
  return python.replace(MAP_LINE, () => `MAZE = [${rows}]`);
}
