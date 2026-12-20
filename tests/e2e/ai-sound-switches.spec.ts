// The sound trainer's switches on screen (AI Lab AI-g2): a parent's yes on the Children page and the
// teacher's class switch in the class settings, both shown only while the `ai_lab_sound` legal
// switch is on. /db/ is faked; the database checks every rule (packages/db ai-sound tests).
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
const isSoundSwitch = (body: unknown) => (body as { p_key?: string }).p_key === 'ai_lab_sound';

test('a parent turns the sound trainer on and off for their child, only while the switch is on', async ({
  page
}) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: unknown[] = [];
  let on = false;
  let switchOn = false;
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
        return route.fulfill(json(isSoundSwitch(route.request().postDataJSON()) && switchOn));
      case '/db/rest/v1/rpc/ai_sound_notice':
        return route.fulfill(json('1.0'));
      case '/db/rest/v1/rpc/my_children_ai_sound':
        return route.fulfill(json([{ learner_id: 'l1', sound_on: on }]));
      case '/db/rest/v1/rpc/set_ai_sound_consent': {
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
  await expect(page.getByTestId('ai-sound-control')).toHaveCount(0);

  switchOn = true;
  await page.reload();
  const control = page.getByTestId('ai-sound-control');
  await control.locator('summary').click();
  await expect(control.locator('summary')).toContainText('Sound trainer in the AI Lab: off');
  await expect(control).toContainText('Nothing is recorded, kept, played back or sent anywhere');
  const turnOn = control.getByRole('button', { name: 'Turn the sound trainer on' });
  await expect(turnOn).toBeDisabled();
  await control.getByLabel(/I allow my child to use the sound trainer/).check();
  await turnOn.click();
  await expect(control.locator('summary')).toContainText('Sound trainer in the AI Lab: on');
  await control.getByRole('button', { name: 'Turn the sound trainer off' }).click();
  await expect(control.locator('summary')).toContainText('Sound trainer in the AI Lab: off');
  expect(calls).toEqual([
    { p_learner: 'l1', p_on: true, p_notice: '1.0' },
    { p_learner: 'l1', p_on: false, p_notice: null }
  ]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('a teacher switches the sound trainer on for a class, only while the switch is on', async ({
  page
}) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: unknown[] = [];
  let switchOn = false;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return route.fulfill(
          json([
            {
              role: 'teacher',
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
              name: 'Grade 4B',
              grade_band: '3-4',
              language: 'en',
              class_code: 'BCDFGH',
              enrol_token: 'f'.repeat(32),
              ai_sound_on: false
            }
          ])
        );
      case '/db/rest/v1/rpc/legal_switch_on':
        return route.fulfill(json(isSoundSwitch(route.request().postDataJSON()) && switchOn));
      case '/db/rest/v1/class_learners':
        return route.fulfill(
          json(
            url.searchParams.get('class_id')
              ? [{ learner_id: 'l1', learners: { nickname: 'Thandi R' } }]
              : [{ class_id: 'c1' }]
          )
        );
      case '/db/rest/v1/rpc/set_class_ai_sound':
        calls.push(route.request().postDataJSON());
        return route.fulfill(json(null));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  const open = async () => {
    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Grade 4B' }).click();
    await page.locator('summary', { hasText: /^Progress$/ }).click();
  };
  await open();
  await expect(page.getByText('Thandi R').first()).toBeVisible();
  await expect(page.getByText('Learners may use the AI Lab sound trainer')).toHaveCount(0);

  switchOn = true;
  await open();
  const box = page.getByTestId('class-ai-sound');
  await expect(box).not.toBeChecked();
  await box.check();
  await expect.poll(() => calls).toEqual([{ p_class: 'c1', p_on: true }]);
  await expect(box).toBeChecked();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
