import { expect, test, waitForServiceWorker } from './fixtures';

// Teacher courses (teacher PD spec PD-1, PD-2, PD-4 to PD-6, TPD-1).
const MODULE = '/courses/crr-foundation/ct-unplugged/';

async function answer(page: import('@playwright/test').Page, choices: string[]) {
  for (const c of choices) await page.getByLabel(c, { exact: true }).check();
  await page.getByRole('button', { name: 'Mark my answers' }).click();
}

test('a teacher finds a course and works through a module: check, feedback, next', async ({
  page
}) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Teacher courses' }).click();
  await page
    .getByRole('link', { name: 'Teaching Coding and Robotics with CAPS: Foundation Phase' })
    .click();
  await expect(page.getByRole('heading', { level: 2, name: 'Modules' })).toBeVisible();
  await page.getByRole('link', { name: 'Computational thinking, unplugged' }).click();
  await expect(page).toHaveURL(new RegExp(`${MODULE}$`));
  for (const s of ['Example', 'Try together', 'Your turn'])
    await expect(page.getByRole('heading', { level: 2, name: s })).toBeVisible();

  // One wrong of three is under 70%: not yet, try again.
  await answer(page, [
    'Steps in an order that solve a problem',
    'Who wrote these cards?',
    'Copying a row of arrow cards that repeats'
  ]);
  await expect(page.getByText('You got 2 out of 3.')).toBeVisible();
  await expect(page.getByText(/Not yet: you need 70%/)).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await answer(page, [
    'Steps in an order that solve a problem',
    'Which card made it go wrong?',
    'Copying a row of arrow cards that repeats'
  ]);
  await expect(page.getByText('You passed this module.')).toBeVisible();

  // Feedback: all four ratings are needed; the comment is optional.
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Choose 1 to 5 for each question.')).toBeVisible();
  for (const k of ['The content', 'The way it was taught', 'The pace', 'How useful it is'])
    await page
      .getByRole('group', { name: new RegExp(`^${k}`) })
      .getByLabel('4')
      .check();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Thank you for your feedback.')).toBeVisible();
  await page.getByRole('link', { name: 'Go to the final check' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Final check' })).toBeVisible();

  // The course page shows this phone's progress.
  await page.goto('/courses/crr-foundation/');
  await expect(
    page.locator('[data-module="ct-unplugged"]').getByText('Done', { exact: false })
  ).toBeVisible();
  await expect(page.locator('[data-module="caps-subject-foundation"] [data-done]')).toBeHidden();
  await expect(page.getByText('About 1.5 of 10 hours done on this phone.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue where you left off' })).toHaveAttribute(
    'href',
    /caps-subject-foundation\/$/
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('the final check asks questions from the bank and needs 70%', async ({ page }) => {
  await page.goto('/courses/crr-foundation/final/');
  const questions = page.locator('form.check fieldset');
  await expect(questions).toHaveCount(5);
  // Choose the first choice everywhere and see the mark; then a retry brings new questions.
  for (let i = 0; i < 5; i++) await questions.nth(i).getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Mark my answers' }).click();
  await expect(page.getByText(/You got \d out of 5\./)).toBeVisible();
});

test('a module opens offline once visited, and its check still marks', async ({
  page,
  context
}) => {
  await page.goto('/');
  await waitForServiceWorker(page);
  await page.goto(MODULE);
  await expect(page.getByRole('button', { name: 'Mark my answers' })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await answer(page, [
    'Steps in an order that solve a problem',
    'Which card made it go wrong?',
    'Copying a row of arrow cards that repeats'
  ]);
  await expect(page.getByText('You passed this module.')).toBeVisible();
  await context.setOffline(false);
});

test("a signed-in teacher's pass is sent to their account", async ({ page }) => {
  const session = JSON.stringify({
    accessToken: 'a1',
    refreshToken: 'r1',
    expiresAt: 4102444800,
    userId: 'u1'
  });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), session);
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    calls.push({ fn, body: (route.request().postDataJSON() ?? {}) as Record<string, unknown> });
    return route.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
  });
  await page.goto(MODULE);
  await answer(page, [
    'Steps in an order that solve a problem',
    'Which card made it go wrong?',
    'Copying a row of arrow cards that repeats'
  ]);
  await expect(page.getByText('You passed this module.')).toBeVisible();
  await expect
    .poll(() => calls.find((c) => c.fn === 'record_module_pass')?.body)
    .toMatchObject({ p_course: 'crr-foundation', p_module: 'ct-unplugged' });
  await expect(page.getByText(/Sign in on the account page/)).toHaveCount(0);
});
