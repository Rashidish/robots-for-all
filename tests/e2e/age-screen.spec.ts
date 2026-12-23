// The neutral age screen (access and profile AP-6a, AP-b1): while its legal switch is on, an adult
// who hasn't answered gives a full birth date once (no default); under 18, the account is paused,
// the page leads to the learner route and this phone waits 24 hours before answering again.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});

async function mockDb(page: Page, state: { open: boolean; answered: boolean; paused: boolean }) {
  const sent: unknown[] = [];
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const fn = /\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (fn === 'adult_age_state') return reply(state);
    if (fn === 'answer_adult_age') {
      const body = route.request().postDataJSON() as { p_birth: string };
      sent.push(body);
      const under = body.p_birth > '2010-01-01';
      if (under) state.paused = true;
      else state.answered = true;
      return reply(under ? 'under_18' : 'adult');
    }
    return reply(fn ? null : []);
  });
  return sent;
}

test('nothing is asked while the age screen is off', async ({ page }) => {
  await mockDb(page, { open: false, answered: false, paused: false });
  await page.goto('/account/');
  await expect(page.getByText('You’re signed in.')).toBeVisible();
  await expect(page.getByTestId('age-screen')).toHaveCount(0);
  await expect(
    page.getByLabel('Your name as others see it (for example Mrs Dlamini)')
  ).toBeVisible();
});

test('an adult gives a full birth date once, with no default', async ({ page }) => {
  const sent = await mockDb(page, { open: true, answered: false, paused: false });
  await page.goto('/account/');
  const screen = page.getByTestId('age-screen');
  await expect(screen).toBeVisible();
  // The rest of the account waits for the answer.
  await expect(page.getByLabel('Your name as others see it (for example Mrs Dlamini)')).toHaveCount(
    0
  );
  await expect(screen.getByLabel('Day')).toHaveValue('');
  await expect(screen.getByLabel('Month')).toHaveValue('');
  await expect(screen.getByLabel('Year')).toHaveValue('');
  expect(
    (await new AxeBuilder({ page }).include('[data-testid="age-screen"]').analyze()).violations
  ).toEqual([]);
  // Not a real date: nothing is sent.
  await screen.getByLabel('Day').fill('31');
  await screen.getByLabel('Month').selectOption({ label: 'February' });
  await screen.getByLabel('Year').fill('1990');
  await screen.getByRole('button', { name: 'Continue' }).click();
  await expect(screen.getByRole('alert')).toHaveText('Check the date. It must be a real date.');
  expect(sent).toEqual([]);
  await screen.getByLabel('Day').fill('17');
  await screen.getByLabel('Month').selectOption({ label: 'May' });
  await screen.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByLabel('Your name as others see it (for example Mrs Dlamini)')
  ).toBeVisible();
  expect(sent).toEqual([{ p_birth: '1990-05-17' }]);
  await expect(page.getByTestId('age-screen')).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('a date under 18 pauses the account and this phone waits', async ({ page }) => {
  const sent = await mockDb(page, { open: true, answered: false, paused: false });
  await page.goto('/account/');
  const screen = page.getByTestId('age-screen');
  await screen.getByLabel('Day').fill('3');
  await screen.getByLabel('Month').selectOption({ label: 'March' });
  await screen.getByLabel('Year').fill('2014');
  await screen.getByRole('button', { name: 'Continue' }).click();
  const paused = page.getByTestId('age-paused');
  await expect(paused).toContainText('Ask a parent or your school to register you');
  await expect(paused.getByRole('link', { name: 'How learners sign in' })).toHaveAttribute(
    'href',
    '/class/'
  );
  expect(sent).toEqual([{ p_birth: '2014-03-03' }]);
  expect(await page.evaluate(() => localStorage.getItem('rfa-age-wait'))).toMatch(/^\d+$/);
});

test('a phone that is waiting is not asked again', async ({ page }) => {
  await mockDb(page, { open: true, answered: false, paused: false });
  await page.addInitScript(() => localStorage.setItem('rfa-age-wait', String(Date.now())));
  await page.goto('/account/');
  const screen = page.getByTestId('age-screen');
  await expect(screen.getByRole('status')).toHaveText(
    "The date of birth can't be given again on this phone today. Try again tomorrow."
  );
  await expect(screen.getByLabel('Day')).toHaveCount(0);
});
