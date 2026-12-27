// Nuggets NG-e2b (docs/specs/nuggets.md NG-36, NG-37): on the parent's page, a parent picks their
// child's wall name from the word list and switches the child off the boards. /db/ is faked.
import { expect, test } from './fixtures';

test('a parent picks a wall name for their child and keeps them off the boards', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls: { fn: string; body: unknown }[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    if (url.pathname === '/db/rest/v1/learners')
      return reply([
        {
          id: 'l1',
          nickname: 'Thandi R',
          grade: 5,
          avatar: 'rocket',
          language: 'en',
          created_at: '2026-11-25T05:00:00Z',
          wall_adjective: null,
          wall_animal: null,
          wall_number: null,
          nuggets_wall_hidden: false
        }
      ]);
    return url.pathname.startsWith('/db/rest/v1/')
      ? reply(rpc ? null : [])
      : route.fulfill({ status: 404, body: '{}' });
  });

  await page.goto('/account/');
  await expect(page.getByRole('heading', { name: 'Your children' })).toBeVisible();
  const wall = page.getByTestId('child-wall');
  await expect(wall.locator('summary')).toContainText('no wall name, so on no board');
  await wall.locator('summary').click();
  await wall.getByLabel('Word').selectOption('brave');
  await wall.getByLabel('Animal').selectOption('kudu');
  await wall.getByLabel('Number (1 to 99)').fill('7');
  await wall.getByRole('button', { name: 'Save the wall name' }).click();
  await expect(wall.locator('summary')).toContainText('Brave Kudu 7');
  expect(calls).toContainEqual({
    fn: 'set_nuggets_wall_name',
    body: { p_learner: 'l1', p_adjective: 'brave', p_animal: 'kudu', p_number: 7 }
  });

  await wall.getByLabel('Keep my child off the boards').check();
  await expect(wall.locator('summary')).toContainText('switched off');
  expect(calls).toContainEqual({
    fn: 'set_nuggets_wall_hidden',
    body: { p_learner: 'l1', p_hidden: true }
  });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
