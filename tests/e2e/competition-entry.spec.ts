// Competitions CPT-2 (CP-4, CP-5): a run entered from the editor while offline is kept on the
// phone and sent when the connection returns; the score shown is the competition service's.
import { expect, test, type Page } from '@playwright/test';
import { runProgram } from './fixtures';

// Board care first (board-care BC-3): these lessons open only after Board care.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('rfa-board-care-done', '1');
    // The on-screen micro:bit's first-time tour would cover the editor (as in fixtures.ts).
    localStorage.setItem('rfa-guide-tour:sim', '1');
  });
});

const simulator = (page: Page) => page.frameLocator('iframe[title="On-screen micro:bit"]');

test('an offline entry is kept and sent when back online', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const now = Date.now();
  await page.route('**/db/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        route.request().url().endsWith('/rpc/competitions_to_enter')
          ? [
              {
                id: '33333333-3333-4333-8333-333333333333',
                name: 'Tunnel Cup',
                format: 'sim_challenge',
                world_id: 'dark-tunnel',
                opens_at: new Date(now - 86_400_000).toISOString(),
                closes_at: new Date(now + 86_400_000).toISOString(),
                max_attempts: 3,
                attempts: 0,
                maze_number: 7,
                maze_size: 4
              }
            ]
          : []
      )
    })
  );
  const entered: Record<string, unknown>[] = [];
  // Routed requests still answer while the browser is "offline", so the fake service refuses too.
  let offline = false;
  await page.route('**/compete/enter', async (route) => {
    if (offline) return route.abort('internetdisconnected');
    entered.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        entry: 'e1',
        attempts: 1,
        best: true,
        report: { status: 'done', timeMs: 4200, score: 100 }
      })
    });
  });

  await page.goto('/lessons/p2-robot-01/');
  await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
  await expect(page.getByLabel('World', { exact: true })).toHaveValue('dark-tunnel');
  await runProgram(page);
  const a = simulator(page).locator('#ButtonA');
  await expect(a).toBeAttached({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await a.dispatchEvent('mousedown');
  await page.waitForTimeout(150);
  await a.dispatchEvent('mouseup');
  await expect(page.locator('.robot-world .result')).toHaveText(/Challenge done!/, {
    timeout: 20_000
  });

  const panel = page.getByRole('region', { name: 'Enter a competition' });
  await expect(panel.getByText('Tunnel Cup')).toBeVisible();
  offline = true;
  await context.setOffline(true);
  await panel.getByRole('button', { name: 'Enter this run' }).click();
  await expect(panel.getByText('Saved on this phone.')).toBeVisible();
  await expect(panel.getByText('Entries waiting to be sent: 1')).toBeVisible();
  expect(entered).toHaveLength(0);

  offline = false;
  await context.setOffline(false);
  await expect(panel.getByText(/Tunnel Cup:\s*Entered\./)).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByText('Your best so far!')).toBeVisible();
  expect(entered).toHaveLength(1);
  const sent = entered[0] ?? {};
  expect(sent).toMatchObject({
    competition: '33333333-3333-4333-8333-333333333333',
    world: 'dark-tunnel'
  });
  expect(String(sent['program'])).toContain('rfa_robot');
  expect((sent['calls'] as unknown[]).length).toBeGreaterThan(0);
  expect(sent).not.toHaveProperty('score');
  expect(await page.evaluate(() => localStorage.getItem('rfa-competition-outbox-v1'))).toBe('[]');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
