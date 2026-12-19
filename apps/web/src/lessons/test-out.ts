// Test out (learn your way LW-11): a short check, made from the `checks` of a level's lessons, to
// start at the next level. Only levels whose lessons have at least 3 check questions offer one; the
// answers are marked on the phone and never kept, only the level you start at (as the start quiz).
import { LEVELS, type Level } from './levels';

export interface CheckQuestion {
  q: string;
  choices: readonly string[];
  answer: number;
}

export const TEST_OUT_MIN = 3;
export const TEST_OUT_MAX = 5;

/** Up to five questions, one from each lesson in turn, so the check covers the level. */
export function testOutQuestions(
  lessons: readonly (readonly CheckQuestion[])[],
  max = TEST_OUT_MAX
): CheckQuestion[] {
  const out: CheckQuestion[] = [];
  for (let round = 0; out.length < max; round++) {
    const row = lessons.flatMap((checks) => {
      const question = checks[round];
      return question ? [question] : [];
    });
    if (row.length === 0) break;
    out.push(...row.slice(0, max - out.length));
  }
  return out.length >= TEST_OUT_MIN ? out : [];
}

/** Passed with at least 80% right (4 of 5, 3 of 4, 3 of 3). */
export function testOutPassed(
  questions: readonly CheckQuestion[],
  answers: readonly (number | null)[]
): boolean {
  const right = questions.filter((q, i) => answers[i] === q.answer).length;
  return questions.length > 0 && right >= Math.ceil(questions.length * 0.8);
}

/** The level a pass lets you start at; null from the last level. */
export function nextLevel(level: Level): Level | null {
  return LEVELS[LEVELS.indexOf(level) + 1] ?? null;
}
