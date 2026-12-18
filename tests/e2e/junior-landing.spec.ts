// Junior landing (junior tab spec JT-7, step JT-c3a): a teacher sets a class to open on the Junior
// home after sign-in, and a parent sets it for their child. The sign-in redirect itself is in
// learner-sign-in.spec.ts.
import { expect, type Page, test } from './fixtures';

async function signedIn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
}

type Call = { fn: string; body: unknown };

test('a teacher sets a class to open on the Junior home', async ({ page }) => {
  await signedIn(page);
  const calls: Call[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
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

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 3A' }).click();
  const panel = page.getByTestId('class-junior-landing');
  await panel.locator('summary').click();
  const box = panel.getByLabel('This class opens on the Junior home');
  await expect(box).toBeEnabled();
  await box.check();
  await expect(panel.getByText('This class now opens on the Junior home.')).toBeVisible();
  expect(calls).toContainEqual({
    fn: 'set_junior_landing',
    body: { p_kind: 'class', p_id: 'c1', p_on: true }
  });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('a parent sets their child to open on the Junior home; Grades R–2 always do', async ({
  page
}) => {
  await signedIn(page);
  const calls: Call[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    switch (url.pathname) {
      case '/db/rest/v1/learners':
        return reply([
          {
            id: 'l1',
            nickname: 'Thandi R',
            grade: 4,
            avatar: 'rocket',
            language: 'en',
            created_at: '2026-11-25T05:00:00Z',
            junior_landing: false
          },
          {
            id: 'l2',
            nickname: 'Sipho',
            grade: 1,
            avatar: 'star',
            language: 'en',
            created_at: '2026-11-25T05:00:00Z',
            junior_landing: false
          }
        ]);
      default:
        return url.pathname.startsWith('/db/rest/v1/')
          ? reply(rpc ? null : [])
          : route.fulfill({ status: 404, body: '{}' });
    }
  });

  await page.goto('/account/');
  await expect(page.getByRole('heading', { name: 'Your children' })).toBeVisible();
  const controls = page.getByTestId('child-junior');
  await expect(controls).toHaveCount(2);
  const older = controls.nth(0);
  await expect(older.locator('summary')).toContainText('Opens on Junior: off');
  await older.locator('summary').click();
  await older.getByLabel('Open on the Junior home after signing in').check();
  await expect(page.getByText('Your child now opens on the Junior home.')).toBeVisible();
  await expect(older.locator('summary')).toContainText('Opens on Junior: on');
  expect(calls).toContainEqual({
    fn: 'set_junior_landing',
    body: { p_kind: 'learner', p_id: 'l1', p_on: true }
  });
  const younger = controls.nth(1);
  await expect(younger.locator('summary')).toContainText('Opens on Junior: on');
  await younger.locator('summary').click();
  await expect(younger.getByRole('checkbox')).toBeDisabled();
});
