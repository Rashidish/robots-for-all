// The breadboard (electronics lab EL-2): a half-size board, as in most kits. Holes are named
// like a real one: columns 1–30, rows a–e (top half) and f–j (bottom half); each column's five
// holes in one half are joined under the board. Two power rails run along each long edge:
// "+t3" is the top + rail at column 3, "-b10" the bottom − rail at column 10. The micro:bit and
// parts that don't sit on the board (a battery pack's leads) use their own named points.

export const COLUMNS = 30;
const TOP = 'abcde';
const BOTTOM = 'fghij';

const HOLE = /^([a-j])([1-9]|[12]\d|30)$/;
const RAIL = /^([+-])([tb])([1-9]|[12]\d|30)$/;

/** True for a breadboard hole or rail hole name. */
export const isHole = (name: string) => HOLE.test(name) || RAIL.test(name);

/**
 * The net a point belongs to before any wire: a column strip, a rail, or (for a point off the
 * board, like a micro:bit pin "mb.P0") the point itself.
 */
export function netOf(point: string): string {
  const hole = HOLE.exec(point);
  if (hole) {
    const [, row = '', col = ''] = hole;
    return `${TOP.includes(row) ? 'top' : 'bottom'}${col}`;
  }
  const rail = RAIL.exec(point);
  if (rail) return `${rail[1] === '+' ? 'plus' : 'minus'}-${rail[2] ?? ''}`;
  return point;
}

/** Every hole of the board, for drawing it. */
export function holes(): string[] {
  const out: string[] = [];
  for (let c = 1; c <= COLUMNS; c += 1) {
    for (const r of TOP + BOTTOM) out.push(`${r}${String(c)}`);
    for (const rail of ['+t', '-t', '+b', '-b']) out.push(`${rail}${String(c)}`);
  }
  return out;
}

export const BOARD_ROWS = { top: TOP, bottom: BOTTOM } as const;
