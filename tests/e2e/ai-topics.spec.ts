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
