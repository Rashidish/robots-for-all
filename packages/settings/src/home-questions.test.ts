import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  bandGrades,
  homeQuestionsProblems,
  isoWeek,
  nationalQuestion,
  type HomeQuestion
} from './home-questions';

const one = (over: Partial<HomeQuestion> = {}): HomeQuestion => ({
  week: '2027-W03',
  band: '3-4',
  question: { en: 'What made the rhino nod?' },
  lesson: 'p1-crank-01',
  ai_generated: true,
  reviewed_by: null,
  ...over
});
const lessons = new Map([
  ['p1-crank-01', [3, 4]],
  ['j-tap-01', [0]]
]);

describe('national weekly questions (PE-2)', () => {
  it('accepts the questions in the repo', () => {
    const raw = JSON.parse(
      readFileSync(new URL('../../../content/home/questions.json', import.meta.url), 'utf8')
    ) as { questions: { lesson: string | null }[] };
    // Every lesson named is checked against the real lessons when the site is built; here, the
    // file's shape and its one-per-week rule.
    const all = new Map(raw.questions.flatMap((q) => (q.lesson ? [[q.lesson, [0, 3, 5, 7]]] : [])));
    expect(homeQuestionsProblems(raw, ['en', 'zu'], all).problems).toEqual([]);
  });

  it('allows one question per band and week, with English, in the site languages', () => {
    const check = (qs: HomeQuestion[]) =>
      homeQuestionsProblems({ questions: qs }, ['en', 'zu'], lessons).problems;
    expect(check([one(), one({ band: 'R-2', lesson: 'j-tap-01' })])).toEqual([]);
    expect(check([one(), one()])).toEqual(['2027-W03 3-4: only one question per band and week']);
    expect(check([one({ question: { zu: 'Yini eyenze ubhejane?' } })])).toEqual([
      '2027-W03 3-4: the question needs English ("en")'
    ]);
    expect(check([one({ question: { en: 'Why?  Because.?', xh: 'Kutheni na?' } })])).toEqual([
      '2027-W03 3-4: "xh" is not a language in content/i18n/languages.json'
    ]);
  });

  it('points only to a lesson with Try at home, for the band', () => {
    const check = (q: HomeQuestion) =>
      homeQuestionsProblems({ questions: [q] }, ['en'], lessons).problems;
    expect(check(one({ lesson: 'p1-gear-01' }))).toEqual([
      '2027-W03 3-4: lesson "p1-gear-01" has no Try at home section'
    ]);
    expect(check(one({ band: '7-9' }))).toEqual([
      '2027-W03 7-9: lesson "p1-crank-01" is not for grades 7-9'
    ]);
    expect(check(one({ lesson: null }))).toEqual([]);
    expect(
      homeQuestionsProblems({ questions: [one({ week: '2027-3' })] }, ['en'], lessons).problems
    ).toHaveLength(1);
  });

  it('knows the grades of each band', () => {
    expect(bandGrades('R-2')).toEqual([0, 1, 2]);
    expect(bandGrades('7-9')).toEqual([7, 8, 9]);
  });

  it('works out the ISO week', () => {
    expect(isoWeek(new Date('2027-01-04T10:00:00Z'))).toBe('2027-W01');
    expect(isoWeek(new Date('2027-01-18T10:00:00Z'))).toBe('2027-W03');
    expect(isoWeek(new Date('2027-01-01T10:00:00Z'))).toBe('2026-W53');
    expect(isoWeek(new Date('2026-12-28T10:00:00Z'))).toBe('2026-W53');
  });

  it('sends only reviewed questions, in the parent language when there is one', () => {
    const qs = [
      one(),
      one({
        band: 'R-2',
        reviewed_by: 'A Reviewer',
        question: { en: 'Which way did I go?', zu: 'Ngaya ngakuphi?' }
      })
    ];
    expect(nationalQuestion(qs, '3-4', '2027-W03', 'en')).toBeNull();
    expect(nationalQuestion(qs, '3-4', '2027-W03', 'en', true)?.text).toBe(
      'What made the rhino nod?'
    );
    expect(nationalQuestion(qs, 'R-2', '2027-W03', 'zu')).toEqual({
      text: 'Ngaya ngakuphi?',
      lang: 'zu',
      lesson: 'p1-crank-01'
    });
    expect(nationalQuestion(qs, 'R-2', '2027-W03', 'xh')?.lang).toBe('en');
    expect(nationalQuestion(qs, 'R-2', '2027-W04', 'en')).toBeNull();
  });
});
