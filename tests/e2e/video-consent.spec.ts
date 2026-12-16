// The parent's video control (submissions SUB-6b2b, lawyer review §2.2a): shown on Your children
// only while the `video` switch is on; off by default; on only with the parent's tick. /db/ is
// faked.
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
const CHILD = {
  id: 'l1',
  nickname: 'Thandi R',
  grade: 4,
  avatar: 'rocket',
  language: 'en',
  created_at: '2026-11-25T05:00:00Z'
};

test('a parent turns short videos on and off, only while the switch is on', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: unknown[] = [];
  let on = false;
  let switchOn = false;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/learners':
        return route.fulfill(json([CHILD]));
      case '/db/rest/v1/rpc/legal_switch_on':
        return route.fulfill(
          json((route.request().postDataJSON() as { p_key: string }).p_key === 'video' && switchOn)
        );
      case '/db/rest/v1/rpc/my_children_video':
        return route.fulfill(json([{ learner_id: 'l1', video: on }]));
      case '/db/rest/v1/rpc/set_video_consent': {
        const body = route.request().postDataJSON() as { p_on: boolean };
        calls.push(body);
        on = body.p_on;
        return route.fulfill(json(null));
      }
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  await page.goto('/account/');
  await expect(page.getByText('Thandi R').first()).toBeVisible();
  await expect(page.getByTestId('video-control')).toHaveCount(0);

  switchOn = true;
  await page.reload();
  await page.locator('summary', { hasText: 'Short videos' }).click();
  await expect(page.getByText('Short videos: off')).toBeVisible();
  await expect(page.getByTestId('video-control')).toContainText('never sent to an AI');
  const turnOn = page.getByRole('button', { name: 'Turn videos on' });
  await expect(turnOn).toBeDisabled();
  await page.getByLabel(/I allow my child to hand in short videos/).check();
  await turnOn.click();
  await expect(page.getByRole('status')).toHaveText('Your child can hand in short videos.');
  await expect(page.getByText('Short videos: on')).toBeVisible();
  await page.getByRole('button', { name: 'Turn videos off' }).click();
  await expect(page.getByText('Short videos: off')).toBeVisible();
  expect(calls).toEqual([
    { p_learner: 'l1', p_on: true, p_notice: '1.0' },
    { p_learner: 'l1', p_on: false, p_notice: null }
  ]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
