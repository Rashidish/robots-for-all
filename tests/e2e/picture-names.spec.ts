// A Junior child's picture name on the parent's Children page (access AP-12, AP-c2): shown as two
// pictures and four numbers, and the parent chooses the two pictures with the child. /db/ is faked;
// the database checks who may read and change it (packages/db picture-names tests).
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

test('a parent sees their Junior child’s picture name and chooses new pictures with them', async ({
  page
}) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/learners':
        return route.fulfill(
          json([
            {
              id: 'l1',
              nickname: 'Sipho',
              grade: 1,
              avatar: 'rocket',
              language: 'en',
              created_at: '2026-11-25T05:00:00Z'
            }
          ])
        );
      case '/db/rest/v1/rpc/my_children_picture_names':
        return route.fulfill(json([{ learner_id: 'l1', picture_name: 'lion-dog-0042' }]));
      case '/db/rest/v1/rpc/set_picture_name': {
        calls.push(route.request().postDataJSON());
        return route.fulfill(json('owl-frog-0042'));
      }
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  await page.goto('/account/');
  await expect(page.getByRole('img', { name: 'Lion Dog 0042' })).toBeVisible();
  await page.getByRole('button', { name: 'Choose the pictures with the child' }).click();
  const grid = page.getByRole('group', { name: 'Choose the pictures with the child' });
  await grid.getByRole('button', { name: 'Owl' }).click();
  await grid.getByRole('button', { name: 'Frog' }).click();
  await expect(page.getByRole('img', { name: 'Owl Frog 0042' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Show the child their new picture name');
  expect(calls).toEqual([{ p_learner: 'l1', p_first: 'owl', p_second: 'frog' }]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
