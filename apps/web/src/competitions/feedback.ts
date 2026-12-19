// The feedback survey block (event builder EV-58, EV-k3c; migration 0298): the answer form and its
// payload, the organiser's question form, and the results as shares for the bars.
import { FEEDBACK_LIMITS } from '../../../../packages/events/src/blocks';

export type QuestionKind = 'stars' | 'choice' | 'text';
export interface Question {
  id: string;
  kind: QuestionKind;
  prompt: string;
  choices: string[];
  answered: boolean;
}
export interface Result {
  count: number;
  average: number | null;
  counts: number[] | null;
  texts: string[] | null;
}
export interface Survey {
  id: string;
  name: string;
  on: boolean;
  can_edit: boolean;
  open: boolean;
  /** How the caller answers: an adult, a child (no text questions), or null (organiser). */
  answerer: 'adult' | 'child' | null;
  questions: Question[];
  mine: Record<string, number | string> | null;
  responses: number | null;
  results: Record<string, Result> | null;
}

/** The answer form, one string per question ('' = not answered). */
export const answerForm = (s: Survey): Record<string, string> =>
  Object.fromEntries(
    s.questions.map((q) => [q.id, s.mine?.[q.id] === undefined ? '' : String(s.mine[q.id])])
  );

/** The form as the database's answers: numbers for stars and choices, trimmed texts; blanks left out. */
export function answerPayload(
  form: Record<string, string>,
  questions: readonly Question[]
): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const q of questions) {
    const v = (form[q.id] ?? '').trim();
    if (v === '') continue;
    out[q.id] = q.kind === 'text' ? v.slice(0, FEEDBACK_LIMITS.text) : Number(v);
  }
  return out;
}

/** Each count as a whole percentage of the answers (for the bars and their words). */
export const shares = (counts: readonly number[]): number[] => {
  const total = counts.reduce((a, b) => a + b, 0);
  return counts.map((n) => (total === 0 ? 0 : Math.round((n * 100) / total)));
};

export interface QuestionForm {
  id: string | null;
  kind: QuestionKind;
  prompt: string;
  /** One answer per line. */
  choices: string;
}

export const emptyQuestionForm = (): QuestionForm => ({
  id: null,
  kind: 'stars',
  prompt: '',
  choices: ''
});

export const formFromQuestion = (q: Question): QuestionForm => ({
  id: q.id,
  kind: q.kind,
  prompt: q.prompt,
  choices: q.choices.join('\n')
});

const choiceList = (text: string): string[] =>
  text
    .split('\n')
    .map((x) => x.trim())
    .filter((x) => x.length > 0);

/** What is wrong with the question, as label keys (empty when it can be saved). */
export function questionProblems(f: QuestionForm): string[] {
  const out: string[] = [];
  const prompt = f.prompt.trim();
  if (prompt.length < 3 || prompt.length > 120) out.push('comp_fb_problem_prompt');
  if (f.kind === 'choice') {
    const c = choiceList(f.choices);
    if (c.length < 2 || c.length > FEEDBACK_LIMITS.choices || c.some((x) => x.length > 40))
      out.push('comp_fb_problem_choices');
  }
  return out;
}

/** The question as the database's p argument. */
export const questionPayload = (f: QuestionForm) => ({
  kind: f.kind,
  prompt: f.prompt.trim(),
  choices: f.kind === 'choice' ? choiceList(f.choices) : []
});
