// Lesson checks in the simulator (python-pathway PY-5): a lesson names what the learner's
// program must do on the on-screen micro:bit, and the editor ticks each one as it happens.
// The checks travel in the lesson's editor link (`&checks=runs.goal.number-1-6`), so the editor
// needs no lesson data of its own and works offline like the rest of it.

export type LessonCheck =
  { check: 'runs' } | { check: 'goal' } | { check: 'number'; min: number; max: number };

/** The checks as they go in the editor link. */
export function encodeChecks(checks: LessonCheck[]): string {
  return checks.map((c) => (c.check === 'number' ? `number-${c.min}-${c.max}` : c.check)).join('.');
}

/** The checks from the editor link; anything not understood is left out. */
export function decodeChecks(text: string): LessonCheck[] {
  const out: LessonCheck[] = [];
  for (const part of text.split('.').slice(0, 5)) {
    if (part === 'runs' || part === 'goal') out.push({ check: part });
    const m = /^number-(\d)-(\d)$/.exec(part);
    if (m && Number(m[1]) <= Number(m[2])) {
      out.push({ check: 'number', min: Number(m[1]), max: Number(m[2]) });
    }
  }
  return out;
}

/** The key that names a check: one tick each. */
export const checkKey = (c: LessonCheck): string => encodeChecks([c]);

/**
 * The digits 0–9 as the micro:bit's display.show() lights them (5 rows, # lit), read from the
 * on-screen micro:bit itself.
 */
export const DIGITS: Record<number, string> = {
  0: '.##../#..#./#..#./#..#./.##..',
  1: '..#../.##../..#../..#../.###.',
  2: '###../...#./.##../#..../####.',
  3: '####./...#./..#../#..#./.##..',
  4: '..##./.#.#./#..#./#####/...#.',
  5: '#####/#..../####./....#/####.',
  6: '...#./..#../.###./#...#/.###.',
  7: '#####/...#./..#../.#.../#....',
  8: '.###./#...#/.###./#...#/.###.',
  9: '.###./#...#/.###./..#../.#...'
};
const BY_PICTURE = new Map(Object.entries(DIGITS).map(([d, picture]) => [picture, Number(d)]));

/** The digit the display shows, from its 5 rows as "#." text joined by "/", or null. */
export function digitShown(picture: string): number | null {
  return BY_PICTURE.get(picture) ?? null;
}

/** What happened on the micro:bit, for the checks to look at. */
export type CheckEvent =
  | { kind: 'runs'; ok: boolean }
  /** `world`: the robot world the run ended in (a Nugget's three goals, NG-3). */
  | { kind: 'goal'; done: boolean; world?: string }
  | { kind: 'display'; picture: string };

/** The checks this event passes. */
export function passes(checks: LessonCheck[], event: CheckEvent): LessonCheck[] {
  return checks.filter((c) => {
    if (c.check === 'runs') return event.kind === 'runs' && event.ok;
    if (c.check === 'goal') return event.kind === 'goal' && event.done;
    if (event.kind !== 'display') return false;
    const digit = digitShown(event.picture);
    return digit !== null && digit >= c.min && digit <= c.max;
  });
}
