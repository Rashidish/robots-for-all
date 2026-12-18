// How do I…? guides for a teacher's class tools on /account/ (guides spec GD-d4a) on a 360 px
// phone: Help inside a class lists its tasks, and each step points at that class's own controls.
import { expect, type Page, test } from './fixtures';

async function teacher(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.test(url.pathname);
    switch (url.pathname) {
      case '/db/rest/v1/adults':
        return reply([{ display_name: 'Mrs Dlamini' }]);
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: 'o1',
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-11-25'
            }
          }
        ]);
      case '/db/rest/v1/classes':
        return reply(
          url.searchParams.get('select') === 'junior_landing'
            ? [{ junior_landing: false }]
            : [
                {
                  id: 'c1',
                  organisation_id: 'o1',
                  name: 'Grade 3A',
                  grade_band: '3-4',
                  language: 'en',
                  class_code: 'BCDFGH',
                  enrol_token: 'f'.repeat(32)
                }
              ]
        );
      default:
        return reply(rpc ? null : []);
    }
  });
}

test('Help inside a class walks through adding learners', async ({ page }) => {
  await teacher(page);
  await page.goto('/account/');
  const klass = page.locator('details', { has: page.locator('summary', { hasText: 'Grade 3A' }) });
  await klass.locator('summary').first().click();
  await klass.getByRole('button', { name: 'Help', exact: true }).click();
  const menu = klass.getByRole('region', { name: 'Help' });
  await expect(menu.getByRole('button', { name: 'See how your class is doing' })).toBeVisible();
  await menu.getByRole('button', { name: 'Add learners to your class' }).click();

  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toContainText('Send this enrolment link to parents');
  await expect(bubble).toContainText('Step 1 of 3');
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('Learners type this class code');
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('print sign-in cards');
  await bubble.getByRole('button', { name: 'Done' }).click();
  await expect(bubble).toBeHidden();
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll).toBeLessThanOrEqual(360);
});
