// Event builder EV-58 (EV-k3c; migration 0298): an event's feedback survey. Someone who was at the
// event answers it (stars, a choice, a short text); a child gets no text question (the database
// leaves it out and refuses it); the organiser sees the results as counts and bars, opens the
// survey and adds a question. The database checks every change (packages/db event-feedback tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '77777777-7777-4777-8777-777777777777';

function mock(page: Page, as: 'adult' | 'child' | 'organiser') {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const edit = as === 'organiser';
  const questions = [
    { id: 'q1', kind: 'stars', prompt: 'How was the day?', choices: [], answered: true },
    {
      id: 'q2',
      kind: 'choice',
      prompt: 'What did you like most?',
      choices: ['The runs', 'The stands'],
      answered: true
    },
    { id: 'q3', kind: 'text', prompt: 'Anything we can do better?', choices: [], answered: true }
  ];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const reply =
      fn === 'event_feedback'
        ? {
            id: ID,
            name: 'Robot Day',
            on: true,
            can_edit: edit,
            open: !edit,
            answerer: edit ? null : as,
            questions: as === 'child' ? questions.slice(0, 2) : questions,
            mine: null,
            responses: edit ? 4 : null,
            results: edit
              ? {
                  q1: { count: 4, average: 4.5, counts: [0, 0, 0, 2, 2], texts: null },
                  q2: { count: 4, average: null, counts: [3, 1], texts: null },
                  q3: { count: 1, average: null, counts: null, texts: ['More water, please.'] }
                }
              : null
          }
        : fn === 'save_feedback_question'
          ? 'new-id'
          : null;
    await route.fulfill({ json: reply });
  });
  return calls;
}

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  })
);

test('someone who was there answers the survey, anonymously', async ({ page }) => {
  const calls = mock(page, 'adult');
  await page.goto(`/competitions/feedback/?c=${ID}`);
  const form = page.getByTestId('fb-form');
  await expect(form).toContainText('Nobody sees who answered');
  await check(page);
  await page.getByRole('button', { name: 'Send my answers' }).click();
  await expect(page.getByRole('alert')).toHaveText('Answer at least one question.');

  await page.getByRole('group', { name: 'How was the day?' }).getByLabel('4 stars').check();
  await page
    .getByRole('group', { name: 'What did you like most?' })
    .getByLabel('The stands')
    .check();
  await page.getByLabel('Anything we can do better?').fill('  More water, please. ');
  await page.getByRole('button', { name: 'Send my answers' }).click();
  await expect(page.getByRole('status')).toHaveText('Thank you for your answers.');
  expect(calls.find((c) => c.fn === 'answer_feedback')?.body).toEqual({
    p_comp: ID,
    p_answers: { q1: 4, q2: 1, q3: 'More water, please.' }
  });
});

test('a child gets no text question', async ({ page }) => {
  mock(page, 'child');
  await page.goto(`/competitions/feedback/?c=${ID}`);
  await expect(page.getByRole('group', { name: 'How was the day?' })).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await check(page);
});

test('the organiser sees the results, opens the survey and adds a question', async ({ page }) => {
  const calls = mock(page, 'organiser');
  await page.goto(`/competitions/feedback/?c=${ID}`);
  const results = page.getByTestId('fb-results');
  await expect(results).toContainText('People who answered: 4');
  await expect(results).toContainText('Average: 4.5');
  await expect(results).toContainText('The runs: 3 (75%)');
  await expect(results).toContainText('More water, please.');
  await expect(page.getByTestId('fb-form')).toHaveCount(0);
  await check(page);

  await page.getByRole('button', { name: 'Open the survey' }).click();
  expect(calls.find((c) => c.fn === 'set_feedback_open')?.body).toEqual({
    p_comp: ID,
    p_open: true
  });

  await page.getByLabel('Kind of question').selectOption('choice');
  await page.getByLabel('Question', { exact: true }).fill('Will you come back?');
  await page.getByLabel(/Answers to choose from/).fill('Yes');
  await page.getByRole('button', { name: 'Save the question' }).click();
  await expect(page.getByRole('alert')).toContainText('two to five answers');
  await page.getByLabel(/Answers to choose from/).fill('Yes\nMaybe\nNo');
  await page.getByRole('button', { name: 'Save the question' }).click();
  await expect(page.getByRole('status')).toHaveText('Question saved.');
  expect(calls.find((c) => c.fn === 'save_feedback_question')?.body).toEqual({
    p_comp: ID,
    p_id: null,
    p: { kind: 'choice', prompt: 'Will you come back?', choices: ['Yes', 'Maybe', 'No'] }
  });
});
