// AI Lab guess the next word (AI-20): sentences in, a tiny next-word model, guesses and writing
// on; nothing is sent.
import { expect, test } from '@playwright/test';

test('a class teaches a tiny model sentences and watches it guess the next word', async ({
  page
}) => {
  const sent: string[] = [];
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'Guess the next word' }).click();
  await expect(page.getByRole('heading', { name: 'Guess the next word', level: 1 })).toBeVisible();
  page.on('request', (r) => {
    if (r.method() !== 'GET') sent.push(r.url());
  });
  const lab = page.getByTestId('ai-next');
  await lab.getByRole('button', { name: 'Use example sentences' }).click();
  await expect(page.getByTestId('ai-next-learnt')).toContainText('It learnt from 12 sentences');

  // With nothing typed it guesses a first word: "the" started most sentences.
  const guesses = page.getByTestId('ai-next-guesses');
  await expect(guesses.getByRole('listitem').first()).toContainText('the');
  await lab.getByRole('textbox', { name: 'Start a sentence' }).fill('The ranger');
  await expect(guesses.getByRole('listitem')).toHaveCount(2);
  await guesses.getByRole('button', { name: 'drives' }).click();
  await expect(lab.getByRole('textbox', { name: 'Start a sentence' })).toHaveValue(
    'The ranger drives'
  );
  await lab.getByRole('button', { name: 'Write on with the top word' }).click();
  await expect(page.getByTestId('ai-next-written')).toContainText('the robot');
  await lab.getByRole('button', { name: 'Write on by chance' }).click();
  await expect(page.getByTestId('ai-next-written')).toBeVisible();

  await lab.getByRole('textbox', { name: 'Start a sentence' }).fill('zebra');
  await expect(lab.getByText('It has no idea')).toBeVisible();

  // Their own sentences.
  await lab.getByRole('button', { name: 'Forget everything' }).click();
  await lab
    .getByRole('textbox', { name: 'Sentences, one on each line' })
    .fill('I like maths\nI like robots\nI build robots');
  await lab.getByRole('button', { name: 'Teach it' }).click();
  await expect(page.getByTestId('ai-next-learnt')).toContainText('3 sentences');
  expect(sent).toEqual([]);
});
