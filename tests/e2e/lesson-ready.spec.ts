// Lesson readiness (IN-c3; docs/specs/inventory.md IN-9): a signed-in adult who keeps an
// inventory on this phone sees on a lesson page how many learners it is enough for and what is
// short, worked out on the phone with no request. Signed out, nothing shows.
import { readFileSync } from 'node:fs';
import { expect, test, waitForServiceWorker } from './fixtures';

const LESSON = '/lessons/p1-crank-01/';
const USER = 'u-teacher';
const ORG = 'org-1';
const catalogue = JSON.parse(
  readFileSync(new URL('../../content/parts/catalogue.json', import.meta.url), 'utf8')
) as { parts: { id: string }[] };

// Plenty of every catalogue part, but only six wooden skewers (one per learner in this lesson).
const items = catalogue.parts.map((p, n) => ({
  id: `i${n}`,
  class_id: null,
  kind: 'part',
  part: p.id,
  name: null,
  quantity: p.id === 'wooden-skewer' ? 6 : 1000,
  place: null,
  condition: 'good',
  source: null,
  reorder_level: null,
  flagged: false,
  updated_at: '2026-12-16T08:00:00Z',
  kit_parts: [],
  may_change: true
}));

test('an adult sees how many learners their inventory is enough for, offline', async ({
  page,
  context
}) => {
  const db: string[] = [];
  await page.route('**/db/**', (route) => {
    db.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(
    ({ user, org, items }) => {
      localStorage.setItem(
        'rfa-session',
        JSON.stringify({ accessToken: 'x', refreshToken: 'y', expiresAt: 4102444800, userId: user })
      );
      localStorage.setItem(
        'rfa-inventory-orgs',
        JSON.stringify({ user, orgs: [{ id: org, name: 'Ubuntu Primary' }], classes: [] })
      );
      localStorage.setItem(
        'rfa-inventory',
        JSON.stringify({
          [user]: {
            [org]: {
              listing: { admin: true, items, alerts: [], stocktake: null },
              at: '2026-12-16T08:00:00Z'
            }
          }
        })
      );
    },
    { user: USER, org: ORG, items }
  );
  await page.goto(LESSON);
  const ready = page.locator('[data-ready]');
  await expect(ready.getByText('You have enough for 6 learners.')).toBeVisible();
  await expect(ready.getByText('Short for 30 learners:')).toBeVisible();
  await expect(ready.getByText('24 more × wooden skewer (you have 6)')).toBeVisible();

  await ready.getByLabel('Learners', { exact: true }).fill('5');
  await expect(ready.getByText('Nothing is short for 5 learners.')).toBeVisible();

  // Offline after the first load, the panel still works.
  // Lesson pages are cached when visited with the service worker running.
  await waitForServiceWorker(page);
  await page.reload();
  await expect(page.locator('[data-ready]').getByText('Is your inventory enough?')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.locator('[data-ready]').getByText('You have enough for 6 learners.')
  ).toBeVisible();
  await context.setOffline(false);

  expect(db.filter((url) => url.includes('inventory'))).toEqual([]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('signed out, or with no inventory on the phone, nothing shows', async ({ page }) => {
  await page.goto(LESSON);
  await expect(page.getByRole('heading', { name: 'You will need' })).toBeVisible();
  await expect(page.locator('[data-ready]')).toBeHidden();

  await page.evaluate((user) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'x', refreshToken: 'y', expiresAt: 4102444800, userId: user })
    );
  }, USER);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'You will need' })).toBeVisible();
  await expect(page.locator('[data-ready]')).toBeHidden();
});
