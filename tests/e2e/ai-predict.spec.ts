// AI Lab prediction (AI-11): numbers in, a line or curve fitted, the next value predicted, nothing sent.
import { expect, test } from '@playwright/test';

test('a learner fits a line to a growing plant and predicts the next day', async ({ page }) => {
  const sent: string[] = [];
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'Predict with numbers' }).click();
  await expect(page.getByRole('heading', { name: 'Predict with numbers', level: 1 })).toBeVisible();
  page.on('request', (r) => {
    // The anonymous model count (AI-26) is the only thing allowed out; ai-words checks it.
    if (r.method() !== 'GET' && !r.url().endsWith('/rpc/count_ai_models')) sent.push(r.url());
  });
  const lab = page.getByTestId('ai-predict');
  await expect(lab.getByText('Fill in at least 3 rows')).toBeVisible();

  await lab.getByRole('button', { name: 'Example: a bean plant growing' }).click();
  await expect(lab.getByRole('textbox', { name: 'Day, row 5' })).toHaveValue('9');
  const answer = page.getByTestId('ai-predict-answer');
  // The days go up in twos: the next one is day 11, about 13.4 cm on the line.
  await expect(answer).toContainText('At Day 11, the AI predicts Height (cm): 13.4');
  await expect(page.getByTestId('ai-predict-miss')).toContainText('off by about');

  await lab.getByRole('radio', { name: 'Curve' }).check();
  await expect(answer).toContainText('At Day 11');
  await lab.getByRole('textbox', { name: 'Predict for this Day' }).fill('20');
  await expect(answer).toContainText('At Day 20');

  // Their own numbers: a row of their own, then removing rows until it can't fit.
  await lab.getByRole('button', { name: 'Clear the numbers' }).click();
  await lab.getByRole('textbox', { name: 'Day, row 1' }).fill('1');
  await lab.getByRole('textbox', { name: 'Height (cm), row 1' }).fill('3');
  await expect(lab.getByText('Fill in at least 4 rows')).toBeVisible();
  expect(sent).toEqual([]);
});
