// Who the platform reaches (impact reporting §5.2): an adult with no answer yet is asked once,
// for themselves and each learner without one; then it folds away into "About you".
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});

test('a parent answers the one question for themselves and their child', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const saved: { fn: string; body: unknown }[] = [];
  let answered = false;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const fn = /\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (fn === 'my_who')
      return reply([
        answered
          ? { gender: 'female', age_band: '35-49', province: 'Limpopo' }
          : { gender: null, age_band: null, province: null }
      ]);
    if (fn === 'learners_to_answer')
      return reply(answered ? [] : [{ learner_id: 'l1', nickname: 'Thandi R', family: true }]);
    if (fn === 'set_my_who' || fn === 'set_learner_who') {
      saved.push({ fn, body: route.request().postDataJSON() });
      answered = true;
      return reply(null);
    }
    return reply(fn ? null : []);
  });

  await page.goto('/account/');
  const ask = page.getByRole('region', { name: 'One question before you carry on' });
  await expect(ask).toBeVisible();
  // Both answers are needed before saving.
  await ask.getByRole('group', { name: 'About you' }).getByLabel('Female').check();
  await ask.getByRole('button', { name: 'Save answers' }).click();
  expect(saved).toEqual([]);
  await ask.getByLabel('Your age (optional)').selectOption('35-49');
  await ask.getByLabel('Province (optional)').selectOption('Limpopo');
  await ask.getByRole('group', { name: 'Thandi R' }).getByLabel('Female').check();
  await ask.getByLabel('Age', { exact: true }).selectOption('7-9');
  await ask.getByRole('button', { name: 'Save answers' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved. Thank you.');
  expect(saved).toEqual([
    { fn: 'set_my_who', body: { p_gender: 'female', p_age_band: '35-49', p_province: 'Limpopo' } },
    { fn: 'set_learner_who', body: { p_learner: 'l1', p_gender: 'female', p_age_band: '7-9' } }
  ]);
  await expect(ask).toHaveCount(0);

  // Next time, only the folded "About you" with the answers kept.
  await page.reload();
  await expect(page.getByRole('region', { name: 'One question before you carry on' })).toHaveCount(
    0
  );
  await page.getByText('About you: gender, age and province').click();
  await expect(page.getByLabel('Province (optional)')).toHaveValue('Limpopo');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('an adult who answered the age screen sees the age group worked out from it', async ({
  page
}) => {
  // AP-b3: the band comes from the kept year and month, so there is nothing to choose.
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const saved: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const fn = /\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (fn === 'my_who') return reply([{ gender: null, age_band: '25-34', province: null }]);
    if (fn === 'adult_age_state') return reply({ open: true, answered: true, paused: false });
    if (fn === 'learners_to_answer') return reply([]);
    if (fn === 'set_my_who') {
      saved.push(route.request().postDataJSON());
      return reply(null);
    }
    return reply(fn ? null : []);
  });

  await page.goto('/account/');
  const ask = page.getByRole('region', { name: 'One question before you carry on' });
  await expect(ask).toBeVisible();
  await expect(ask.getByText('Your age group: 25 to 34.')).toBeVisible();
  await expect(ask.getByLabel('Your age (optional)')).toHaveCount(0);
  await ask.getByRole('group', { name: 'About you' }).getByLabel('Male', { exact: true }).check();
  await ask.getByRole('button', { name: 'Save answers' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved. Thank you.');
  expect(saved).toEqual([{ p_gender: 'male', p_age_band: '25-34', p_province: null }]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
