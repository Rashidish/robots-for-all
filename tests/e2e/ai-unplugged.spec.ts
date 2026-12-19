// AI Unplugged (docs/specs/ai-lab.md AI-22): the AI Lab links to four printable card activities,
// each with steps, cards to cut out and a teacher's page; prints are counted in paper use.
import { expect, test } from '@playwright/test';

test('AI Unplugged: from the AI Lab to the picture cards and the key', async ({ page }) => {
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'AI Unplugged cards' }).click();
  await expect(page).toHaveURL(/\/ai\/unplugged\/$/);
  await expect(page.locator('[data-unplugged]')).toHaveCount(4);

  await page.getByRole('link', { name: 'Train your partner' }).click();
  await expect(page.getByTestId('unplugged-steps').locator('li')).toHaveCount(5);
  await expect(page.locator('[data-creature]')).toHaveCount(12);
  await expect(page.getByTestId('unplugged-teacher')).toContainText('Cards that fit: 1, 4, 7, 9');
  await expect(page.locator('[data-count-print][data-count-kind="ai_unplugged"]')).toHaveAttribute(
    'data-count-item',
    'ai-train-partner'
  );
});
