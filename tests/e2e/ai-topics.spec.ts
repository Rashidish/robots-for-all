// Understand AI (AI-19): the AI topics on the shared topic engine, reached from the AI Lab.
import { expect, test } from '@playwright/test';

test('a learner finds the Understand AI topics and reads one', async ({ page }) => {
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'Understand AI: the topics' }).click();
  await expect(page.getByRole('heading', { name: 'Understand AI', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Inside AI', level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Trusting AI', level: 2 })).toBeVisible();

  await page.getByRole('link', { name: "What AI is (and isn't)" }).click();
  await expect(
    page.getByRole('heading', { name: "What AI is (and isn't)", level: 1 })
  ).toBeVisible();
  for (const section of ['How it works', 'Red flags', 'Do this instead', 'If it already happened'])
    await expect(page.getByRole('heading', { name: section, level: 2 })).toBeVisible();
  await expect(page.getByText('Dartmouth College')).toBeVisible();
  await page
    .getByRole('link', { name: /Understand AI/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/ai\/topics\/$/);
});

test('an AI lesson links to its AI topics, and the topic links back (AI-5, AI-21)', async ({
  page
}) => {
  await page.goto('/lessons/p2-moves-01/');
  await expect(
    page.getByRole('heading', { name: 'Teach a micro:bit your moves', level: 1 })
  ).toBeVisible();
  // The topic card opens in a dialog that links to the topic's page.
  await page.locator('a[data-machine-card="ai-how-ai-learns"]').click();
  const card = page.getByRole('dialog');
  await expect(card).toBeVisible();
  await card.locator('a[href="/ai/topics/how-ai-learns/"]').click();
  await expect(page).toHaveURL(/\/ai\/topics\/how-ai-learns\/$/);
  await page.locator('a[href="/lessons/p2-moves-01/"]').first().click();
  await expect(page).toHaveURL(/\/lessons\/p2-moves-01\/$/);
});

test('AI lessons and the AI Lab point teachers to the AI and robotics course (AI-24)', async ({
  page
}) => {
  await page.goto('/lessons/p2-moves-01/');
  const link = page.getByTestId('lesson-ai-course').getByRole('link');
  await expect(link).toHaveAttribute('href', '/courses/ai-robotics/');
  await page.goto('/ai/');
  await page.getByTestId('ai-course').getByRole('link').click();
  await expect(page).toHaveURL(/\/courses\/ai-robotics\/$/);
});
