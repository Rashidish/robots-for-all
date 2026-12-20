// AI Lab robots that learn (AI-16, AI-17): path finding step by step, then a maze learner whose
// score rises round after round; nothing is sent.
import { expect, test } from '@playwright/test';

test('a learner watches a search find the shortest way, then trains a robot by reward', async ({
  page
}) => {
  const sent: string[] = [];
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'Robots that learn' }).click();
  await expect(page.getByRole('heading', { name: 'Robots that learn', level: 1 })).toBeVisible();
  page.on('request', (r) => {
    // The anonymous model count (AI-26) is the only thing allowed out; ai-words checks it.
    if (r.method() !== 'GET' && !r.url().endsWith('/rpc/count_ai_models')) sent.push(r.url());
  });
  const lab = page.getByTestId('ai-robots');
  const world = lab.getByRole('group', { name: "The robot's world, 7 squares by 7" });
  await expect(world.getByRole('button')).toHaveCount(49);

  // One step at a time first, then the whole search.
  await lab.getByRole('button', { name: 'One step' }).click();
  await expect(page.getByTestId('ai-robots-search')).toContainText('Squares looked at: 0.');
  await lab.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByTestId('ai-robots-search')).toContainText('Shortest way: 12 steps.', {
    timeout: 20_000
  });

  // Tap a square to add a wall.
  await world.getByRole('button', { name: 'Column 7, row 2: open' }).click();
  await expect(world.getByRole('button', { name: 'Column 7, row 2: wall' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  await lab.getByRole('radio', { name: 'Learn by reward' }).check();
  await lab.getByRole('button', { name: 'Try 1 round' }).click();
  await expect(page.getByTestId('ai-robots-learn')).toContainText('Rounds: 1.');
  for (let i = 0; i < 5; i++) await lab.getByRole('button', { name: 'Try 20 rounds' }).click();
  await expect(page.getByTestId('ai-robots-learn')).toContainText('Rounds: 101.');
  await lab.getByRole('button', { name: 'Forget and start again' }).click();
  await expect(page.getByTestId('ai-robots-learn')).toHaveCount(0);
  expect(sent).toEqual([]);
});
