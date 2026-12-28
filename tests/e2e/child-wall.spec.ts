// A child's wall of fame on the parent's page (nuggets NG-36, NG-37; NG-e2c): the parent picks
// the child's wall name from the word list and leaves the child off the boards. /db/ is faked;
// the rules are tested in packages/db (nuggets-wall.test.ts).
import { expect, test } from './fixtures';

type Call = { fn: string; body: unknown };

test('a parent picks a wall name and leaves their child off the wall', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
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
            wall_adjective: null,
            wall_animal: null,
            wall_number: null,
            nuggets_wall_hidden: false
          }
        ]);
      case '/db/rest/v1/rpc/my_children_classes':
        return reply([
          {
            learner_id: 'l1',
            class_id: 'c1',
            class_name: 'Grade 4B',
            organisation_name: 'Sizwe Primary'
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
  const control = page.getByTestId('child-wall');
  await expect(control.locator('summary')).toContainText('Wall of fame: No wall name yet');
  await control.locator('summary').click();
  await control.getByTestId('child-wall-adjective').selectOption('sunny');
  await control.getByTestId('child-wall-animal').selectOption('meerkat');
  await control.getByTestId('child-wall-number').fill('7');
  await control.getByRole('button', { name: 'Save the wall name' }).click();
  await expect(control.locator('summary')).toContainText('Wall of fame: Sunny Meerkat 7');
  expect(calls).toContainEqual({
    fn: 'set_nuggets_wall_name',
    body: { p_learner: 'l1', p_adjective: 'sunny', p_animal: 'meerkat', p_number: 7 }
  });
  await control.getByLabel('Leave my child off the wall of fame').check();
  await expect(page.getByText('Your child is off the wall of fame.')).toBeVisible();
  await expect(control.locator('summary')).toContainText('Wall of fame: Left off');
  expect(calls).toContainEqual({
    fn: 'set_nuggets_wall_hidden',
    body: { p_learner: 'l1', p_hidden: true }
  });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
