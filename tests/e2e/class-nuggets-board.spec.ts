// The class's wall of fame board (nuggets NG-31, NG-35, NG-38; NG-e2a): the teacher opens it in
// the class console, sees the top rows by wall name only, and lets the whole class see it.
// /db/ is faked; the rules themselves are tested in packages/db (nuggets-wall.test.ts).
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

test('a teacher sees the class board by wall names and lets the class see it', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  let who: unknown = null;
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
        if (url.searchParams.get('select') === 'nuggets_board')
          return route.fulfill(json([{ nuggets_board: 'staff' }]));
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
      case '/db/rest/v1/rpc/nuggets_class_board':
        return route.fulfill(
          json([
            {
              place: 1,
              adjective: 'swift',
              animal: 'rhino',
              number: 42,
              stars: 31,
              me: false,
              taking_part: 12
            },
            {
              place: 2,
              adjective: 'bold',
              animal: 'kudu',
              number: 7,
              stars: 28,
              me: false,
              taking_part: 12
            }
          ])
        );
      case '/db/rest/v1/rpc/set_class_nuggets_board':
        who = route.request().postDataJSON();
        return route.fulfill(json(null));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 4A' }).click();
  await page.locator('summary', { hasText: 'Wall of fame: this class' }).click();
  await expect(page.getByTestId('class-board-count')).toHaveText('12 taking part');
  const rows = page.getByTestId('class-board-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Swift Rhino 42');
  await expect(rows.first()).toContainText('31');
  await expect(page.getByTestId('class-board-who-staff')).toBeChecked();
  await page.getByTestId('class-board-who-class').check();
  await expect(page.getByText('Saved.')).toBeVisible();
  expect(who).toEqual({ p_class: 'c1', p_who: 'class' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
