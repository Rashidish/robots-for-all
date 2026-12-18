// AI Lab self-tuning line follower (AI-18): the robot tunes its own turning in the simulator; the
// tries are listed and nothing is sent.
import { expect, test } from '@playwright/test';

test('a learner lets the robot tune its own turning', async ({ page }) => {
  const sent: string[] = [];
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'A robot that tunes itself' }).click();
  await expect(
    page.getByRole('heading', { name: 'A robot that tunes itself', level: 1 })
  ).toBeVisible();
  page.on('request', (r) => {
    if (r.method() !== 'GET') sent.push(r.url());
  });
  const lab = page.getByTestId('ai-line');
  const best = page.getByTestId('ai-line-best');
  await expect(best).toContainText('Pick a speed');

  // Turn 10 at speed 60 falls off the first bend.
  await lab.getByRole('button', { name: 'Try my number' }).click();
  await expect(best).toContainText('Best turn so far: 10. Lost the line');

  await lab.getByRole('button', { name: 'Tune one round' }).click();
  await lab.getByRole('button', { name: 'Tune until done' }).click();
  await expect(best).toContainText('Tuning done', { timeout: 30_000 });
  await expect(best).toContainText('Finished in');
  await expect(lab.getByRole('listitem').first()).toContainText('Turn ');
  expect(sent).toEqual([]);
});
