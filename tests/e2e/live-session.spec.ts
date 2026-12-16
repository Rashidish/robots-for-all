// Live help sessions, the learner's page (LS-3b; docs/specs/live-sessions.md §3, FR-2, FR-3): the
// list of sessions, the join page with the data each mode uses, and the waiting room. The /db/
// proxy and the session service on /live/api/ are faked; the database checks every rule
// (packages/db live-sessions and live-questions tests). No media server is needed: a waiting
// person gets no join token.
import { expect, test } from './fixtures';

const S = '11111111-2222-4333-8444-555555555555';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
});

test('a session in the list opens its join page, and joining waits for the coach', async ({
  page
}) => {
  const joins: unknown[] = [];
  await page.route('**/db/rest/v1/rpc/live_my_sessions', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: S,
          title: 'Gears help',
          lesson_ids: ['p1-gear-01'],
          starts_at: new Date(Date.now() + 5 * 60_000).toISOString(),
          duration_minutes: 30,
          my_role: 'observer'
        }
      ])
    })
  );
  await page.route('**/live/api/join', (route) => {
    joins.push(route.request().postDataJSON());
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'waiting', role: 'learner' })
    });
  });
  await page.goto('/live/');
  await page.getByRole('link', { name: 'Gears help' }).click();
  await expect(page.getByRole('heading', { name: 'Gears help' })).toBeVisible();
  await expect(page.getByText(/Audio \+ code only: up to 6 MB/)).toBeVisible();
  await expect(page.getByText(/Data saver: up to \d+ MB/)).toBeVisible();
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByText("You're in the waiting room.")).toBeVisible();
  expect(joins[0]).toEqual({ session: S });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a refused join says why in plain words', async ({ page }) => {
  await page.route('**/db/rest/v1/rpc/live_my_sessions', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: S,
          title: 'Gears help',
          lesson_ids: [],
          starts_at: new Date().toISOString(),
          duration_minutes: 30,
          my_role: 'learner'
        }
      ])
    })
  );
  await page.route('**/live/api/join', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'live sessions: you were removed from this session' })
    })
  );
  await page.goto(`/live/?s=${S}`);
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByText('The coach has taken you out of this session.')).toBeVisible();
});

test('with no sessions, the page says so', async ({ page }) => {
  await page.route('**/db/rest/v1/rpc/live_my_sessions', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/db/rest/v1/rpc/my_modules', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.goto('/live/');
  await expect(page.getByText('You have no live sessions coming up.')).toBeVisible();
});
