// The Build TB-f1 (migration 0335; docs/specs/the-build.md §6): a parent says yes once to their
// child's first name in The Build and can stop it again; the card says when another parent still
// has to say yes. /db/ is faked; the database checks every rule (and shows nothing while the
// legal switch is off).
import AxeBuilder from '@axe-core/playwright';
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

test.beforeEach(({ page }) =>
  page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION)
);

test('a parent says yes once to their child’s first name in The Build, then stops it', async ({
  page
}) => {
  const calls: unknown[] = [];
  let yes: boolean | null = null;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/learners':
        return route.fulfill(
          json([
            {
              id: 'l1',
              nickname: 'Rocket',
              grade: 5,
              avatar: 'rocket',
              language: 'en',
              created_at: '2026-11-25T05:00:00Z'
            }
          ])
        );
      case '/db/rest/v1/rpc/my_children_newsletter_names':
        // A second parent hasn't said yes, so the name doesn't show yet.
        return route.fulfill(json([{ learner_id: 'l1', yes, named: false }]));
      case '/db/rest/v1/rpc/answer_newsletter_names': {
        const body = route.request().postDataJSON() as { p_yes: boolean };
        calls.push(body);
        yes = body.p_yes;
        return route.fulfill(json(null));
      }
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  await page.goto('/account/');
  const control = page.getByTestId('build-names-control');
  await expect(control.locator('summary')).toContainText('First name in The Build: No');
  await expect(control).toContainText('One yes covers every issue. No answer means no');
  expect(
    (await new AxeBuilder({ page }).include('[data-testid="build-names-control"]').analyze())
      .violations
  ).toEqual([]);
  await control.getByRole('button', { name: "Yes, show my child's first name" }).click();
  await expect(control.locator('summary')).toContainText('First name in The Build: Yes');
  await control.locator('summary').click();
  await expect(control).toContainText("other parent or guardian hasn't said yes yet");
  await control.getByRole('button', { name: "Stop showing my child's first name" }).click();
  await expect(control.locator('summary')).toContainText('First name in The Build: No');
  expect(calls).toEqual([
    { p_learner: 'l1', p_yes: true },
    { p_learner: 'l1', p_yes: false }
  ]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('with the switch off there is no card', async ({ page }) => {
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/db/rest/v1/learners')
      return route.fulfill(
        json([
          {
            id: 'l1',
            nickname: 'Rocket',
            grade: 5,
            avatar: 'rocket',
            language: 'en',
            created_at: '2026-11-25T05:00:00Z'
          }
        ])
      );
    return route.fulfill(json(url.pathname.includes('/rpc/') ? [] : []));
  });
  await page.goto('/account/');
  await expect(page.getByText('Rocket').first()).toBeVisible();
  await expect(page.getByTestId('build-names-control')).toHaveCount(0);
});
