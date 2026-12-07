// The learner's home (brand §5b, BRAND-2 part 2b): banner, the Continue card from the lesson last
// opened on this phone, icon tiles, This season and the bottom menu, on a 360 px phone.
import { expect, test } from '@playwright/test';

const LEARNER = '00000000-0000-4000-8000-0000000000b2';

test('shows the learner home with the lesson to continue', async ({ page }) => {
  await page.route('**/db/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/cert/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"awarded":[]}' })
  );

  // Open a lesson's slides and move to the second slide: the phone remembers it.
  await page.goto('/lessons/p1-crank-01/slides/');
  await page.getByRole('button', { name: /next/i }).click();
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('rfa-last-lesson') ?? '{}').step)
    )
    .toBe(2);

  await page.goto('/class/');
  await page.evaluate(async (id) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('rfa-learners', 1);
      req.onupgradeneeded = () =>
        req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('sessions', 'readwrite');
        tx.objectStore('sessions').put({
          learnerId: id,
          nickname: 'Thandi R',
          avatar: 'rocket',
          token: 'learner.token.sig',
          expiresAt: Math.floor(Date.now() / 1000) + 86400
        });
        tx.oncomplete = () => resolve();
      };
    });
    sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
  }, LEARNER);
  await page.goto('/me/');

  await expect(page.getByRole('heading', { name: /Hello, Thandi R/ })).toBeVisible();
  const go = page.getByRole('link', { name: /^Continue: / });
  await expect(go).toBeVisible();
  await expect(go).toHaveAttribute('href', '/lessons/p1-crank-01/slides/');
  await expect(go).toContainText(/Slide 2 of \d+/);

  const tiles = page.getByRole('navigation', { name: 'Where to go' });
  for (const name of [
    'Lessons',
    'Code',
    'Simulate',
    'Machines',
    'Electronics',
    'Compete',
    'Badges'
  ]) {
    await expect(tiles.getByRole('link', { name, exact: true })).toBeVisible();
  }

  const menu = page.getByRole('navigation', { name: 'Shortcuts' });
  await expect(menu.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await menu.getByText('Menu').click();
  await expect(menu.getByRole('link', { name: 'Privacy' })).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
  await page.screenshot({ path: 'test-results/learner-home-360.png', fullPage: true });
});
