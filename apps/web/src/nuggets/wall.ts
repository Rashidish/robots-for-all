// The wall of fame's answers from the server, read and shaped for the page (NG-e2a; migrations
// 0529, 0530). Anything unexpected is left out rather than shown.
import { readWallName, type WallName } from './wall-words';

export interface MyBoard {
  class: string;
  /** The class's name, e.g. Grade 5A. */
  name: string;
  who: 'staff' | 'class';
  /** The caller teaches the class, so may choose who sees the board. */
  staff: boolean;
}

export interface MyWall {
  learner: boolean;
  name: WallName | null;
  hidden: boolean;
  boards: MyBoard[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** my_nuggets_wall's answer, or null when it isn't one. */
export function readMyWall(v: unknown): MyWall | null {
  const w = v as Record<string, unknown> | null;
  if (typeof w !== 'object' || w === null || !Array.isArray(w['boards'])) return null;
  const boards: MyBoard[] = [];
  for (const b of w['boards'] as unknown[]) {
    const r = b as Record<string, unknown> | null;
    if (typeof r !== 'object' || r === null) continue;
    const cls = r['class'];
    const name = r['name'];
    const who = r['who'];
    if (typeof cls !== 'string' || !UUID.test(cls) || typeof name !== 'string') continue;
    if (who !== 'staff' && who !== 'class') continue;
    boards.push({ class: cls, name, who, staff: r['staff'] === true });
  }
  return {
    learner: w['learner'] === true,
    name: readWallName(w['name']),
    hidden: w['hidden'] === true,
    boards
  };
}

export interface BoardRow {
  place: number | null;
  name: WallName | null;
  stars: number;
  me: boolean;
}

/** A board row with the board's "taking part" count. */
export type BoardLine = BoardRow & { takingPart: number };

interface RawRow {
  place: unknown;
  adjective: unknown;
  animal: unknown;
  number: unknown;
  stars: unknown;
  me: unknown;
  taking_part: unknown;
}

/** nuggets_class_board's rows; the "taking part" count rides on every row. */
export function readBoardRows(v: unknown): BoardLine[] {
  if (!Array.isArray(v)) return [];
  const out: BoardLine[] = [];
  for (const x of v as RawRow[]) {
    if (typeof x !== 'object' || x === null) continue;
    const takingPart = typeof x.taking_part === 'number' ? x.taking_part : 0;
    const name = readWallName({ adjective: x.adjective, animal: x.animal, number: x.number });
    const stars = typeof x.stars === 'number' ? x.stars : null;
    const place = typeof x.place === 'number' ? x.place : null;
    if (stars === null) {
      // The row that only says how many take part.
      out.push({ place: null, name: null, stars: 0, me: false, takingPart });
      continue;
    }
    out.push({ place, name, stars, me: x.me === true, takingPart });
  }
  return out;
}

export interface BoardView {
  /** 10 or more take part: places are shown (NG-38). */
  ranked: boolean;
  takingPart: number;
  /** Rows to show: the top 10 and your own row, in place order (NG-35). */
  rows: BoardRow[];
  /** Your stars, when you have a row. */
  mine: number | null;
}

export function boardView(rows: BoardLine[]): BoardView {
  const takingPart = rows.reduce((n, r) => Math.max(n, r.takingPart), 0);
  const ranked = takingPart >= 10;
  const mine = rows.find((r) => r.me)?.stars ?? null;
  const shown = rows
    .filter((r) => r.name !== null || r.me)
    .filter((r) => ranked || r.me)
    .map(({ place, name, stars, me }) => ({ place, name, stars, me }))
    .sort((a, b) => (a.place ?? 1000) - (b.place ?? 1000) || Number(a.me) - Number(b.me));
  return { ranked, takingPart, rows: ranked ? shown : [], mine };
}
