// Where my class is stuck (nuggets NG-6, NG-d2): the teacher opens the panel in the class console
// and sees, per Nugget, counts only, the goal most of the class hasn't reached in the Nugget's own
// words, and "fewer than 10" for a small group. /db/ and the Nuggets list are faked.
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

test('a teacher sees where the class is stuck, counts only', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/nuggets-class.json', (route) =>
    route.fulfill(
      json({
        nuggets: [
          {
            id: 'drive-to-gate',
            title: 'Drive to the gate',
            goals: ['It works', 'In 4 blocks', 'Every map']
          },
          {
            id: 'spot-the-fake',
            title: 'Spot the fake giveaway',
            goals: ['All right', 'First go', 'Mixed up']
          }
        ]
      })
    )
  );
  let asked: unknown = null;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return route.fulfill(
          json([
            {
              role: 'admin',
              organisations: {
                id: 'o1',
                name: 'Sizwe Primary',
                kind: 'school',
                verified_at: '2026-11-25'
              }
            }
          ])
        );
      case '/db/rest/v1/classes':
        return route.fulfill(
          json([
            {
              id: 'c1',
              organisation_id: 'o1',
              name: 'Grade 4A',
              grade_band: '3-4',
              language: 'en',
              class_code: 'BCDFGH',
              enrol_token: 'f'.repeat(32)
            }
          ])
        );
      case '/db/rest/v1/class_learners':
        return route.fulfill(json([{ class_id: 'c1' }]));
      case '/db/rest/v1/rpc/nuggets_class_stuck':
        asked = route.request().postDataJSON();
        return route.fulfill(
          json([
            {
              nugget_id: 'drive-to-gate',
              fewer_than_10: false,
              tried: 14,
              finished: 9,
              median_tries: 3.5,
              stuck_at: 2
            },
            {
              nugget_id: 'spot-the-fake',
              fewer_than_10: true,
              tried: null,
              finished: null,
              median_tries: null,
              stuck_at: null
            }
          ])
        );
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 4A' }).click();
  await page.locator('summary', { hasText: 'Where my class is stuck' }).click();
  const gate = page.locator('[data-nugget="drive-to-gate"]');
  await expect(gate.getByText('Drive to the gate')).toBeVisible();
  await expect(gate.getByText('14')).toBeVisible();
  await expect(gate.getByText('3.5')).toBeVisible();
  await expect(gate.getByText('Most are stuck at: In 4 blocks')).toBeVisible();
  await expect(page.locator('[data-nugget="spot-the-fake"]')).toContainText('Fewer than 10 tried');
  expect(asked).toEqual({ p_class: 'c1' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
