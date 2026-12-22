// Voice for children in Build together (BT-C3a): a parent turns voice on or off for their child,
// only while the `children_voice` legal switch is on, agreeing to the wording version the database
// names. /db/ is faked; the database checks every rule (packages/db rooms-voice tests).
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});

test("a parent turns their child's voice on and off, only while the switch is on", async ({
  page
}) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: unknown[] = [];
  let on = false;
  let switchOn = false;
  const json = (body: unknown) => ({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body)
  });
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/learners':
        return route.fulfill(
          json([
            {
              id: 'l1',
              nickname: 'Thandi R',
              grade: 4,
              avatar: 'rocket',
              language: 'en',
              created_at: '2026-11-25T05:00:00Z'
            }
          ])
        );
      case '/db/rest/v1/rpc/legal_switch_on':
        return route.fulfill(
          json(
            (route.request().postDataJSON() as { p_key: string }).p_key === 'children_voice' &&
              switchOn
          )
        );
      case '/db/rest/v1/rpc/children_voice_notice':
        return route.fulfill(json('1.2'));
      case '/db/rest/v1/rpc/my_children_build_voice':
        return route.fulfill(json([{ learner_id: 'l1', voice_on: on }]));
      case '/db/rest/v1/rpc/set_build_voice_consent': {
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
  await expect(page.getByTestId('build-voice-control')).toHaveCount(0);

  switchOn = true;
  await page.reload();
  await page.locator('summary', { hasText: 'Voice in Build together' }).click();
  await expect(page.getByText('Voice in Build together: off')).toBeVisible();
  await expect(page.getByTestId('build-voice-control')).toContainText(
    'Nothing is recorded, stored or written down.'
  );
  const turnOn = page.getByRole('button', { name: 'Turn voice on' });
  await expect(turnOn).toBeDisabled();
  await page.getByLabel(/Let my child talk by voice in Build together with classmates/).check();
  await turnOn.click();
  await expect(page.getByText('Voice in Build together: on')).toBeVisible();
  await page.getByRole('button', { name: 'Turn voice off' }).click();
  await expect(page.getByText('Voice in Build together: off')).toBeVisible();
  expect(calls).toEqual([
    { p_learner: 'l1', p_on: true, p_notice: '1.2' },
    { p_learner: 'l1', p_on: false, p_notice: null }
  ]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
