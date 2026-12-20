import { describe, expect, it } from 'vitest';
import {
  answerForm,
  answerPayload,
  emptyQuestionForm,
  formFromQuestion,
  type Question,
  questionPayload,
  questionProblems,
  shares,
  type Survey
} from './feedback';

const questions: Question[] = [
  { id: 'q1', kind: 'stars', prompt: 'How was the day?', choices: [], answered: true },
  { id: 'q2', kind: 'choice', prompt: 'Best part?', choices: ['Runs', 'Stands'], answered: false },
  { id: 'q3', kind: 'text', prompt: 'Anything else?', choices: [], answered: false }
];
const survey: Survey = {
  id: 'c',
  name: 'Robot Day',
  on: true,
  can_edit: false,
  open: true,
  answerer: 'adult',
  questions,
  mine: { q1: 4, q2: 0 },
  responses: null,
  results: null
};

describe('the feedback survey (EV-k3c)', () => {
  it('fills the form from earlier answers and sends numbers and trimmed texts', () => {
    const form = answerForm(survey);
    expect(form).toEqual({ q1: '4', q2: '0', q3: '' });
    expect(answerPayload({ ...form, q3: '  More water. ' }, questions)).toEqual({
      q1: 4,
      q2: 0,
      q3: 'More water.'
    });
    expect(answerPayload({ q1: '', q2: '1' }, questions)).toEqual({ q2: 1 });
    expect(answerForm({ ...survey, mine: null })).toEqual({ q1: '', q2: '', q3: '' });
  });

  it('turns counts into whole percentages', () => {
    expect(shares([1, 0, 3])).toEqual([25, 0, 75]);
    expect(shares([0, 0])).toEqual([0, 0]);
  });

  it('checks questions: a prompt, and two to five short answers for a choice', () => {
    const f = { ...emptyQuestionForm(), prompt: 'How was the day?' };
    expect(questionProblems(f)).toEqual([]);
    expect(questionProblems({ ...f, kind: 'choice', choices: 'Only one' })).toEqual([
      'comp_fb_problem_choices'
    ]);
    expect(questionProblems({ ...f, prompt: 'Hi' })).toEqual(['comp_fb_problem_prompt']);
    expect(questionPayload({ ...f, kind: 'choice', choices: 'Runs\n\n Stands \n' })).toEqual({
      kind: 'choice',
      prompt: 'How was the day?',
      choices: ['Runs', 'Stands']
    });
    expect(questionPayload({ ...f, choices: 'left over' }).choices).toEqual([]);
    expect(formFromQuestion(questions[1] as Question).choices).toBe('Runs\nStands');
  });
});
