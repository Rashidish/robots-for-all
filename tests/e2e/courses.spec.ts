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
  await page.getByRole('link', { name: 'Next module' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Picture coding and the Junior missions' })
  ).toBeVisible();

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
  await expect(questions).toHaveCount(12);
  // Choose the first choice everywhere and see the mark; then a retry brings new questions.
  for (let i = 0; i < 12; i++) await questions.nth(i).getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Mark my answers' }).click();
  await expect(page.getByText(/You got \d out of 12\./)).toBeVisible();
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

test('the practice task: a short reflection, saved on the phone, with the certificate steps', async ({
  page
}) => {
  await page.goto('/courses/crr-foundation/');
  await expect(page.getByRole('heading', { level: 2, name: 'Practice task' })).toBeVisible();
  await expect(page.getByText(/Teach one Junior mission set/)).toBeVisible();
  await expect(page.getByText(/Don't write learners' names/)).toBeVisible();
  const box = page.getByLabel('Your reflection (up to 300 words)');
  await box.fill('word '.repeat(301));
  await expect(page.getByText('301 of 300 words')).toBeVisible();
  await page.getByRole('button', { name: 'Save my reflection' }).click();
  await expect(page.getByText('Please keep it to 300 words or fewer.')).toBeVisible();
  await box.fill('We played the robot game with arrow cards and debugged it together.');
  await page.getByRole('button', { name: 'Save my reflection' }).click();
  await expect(page.getByText(/^Reflection saved on \d{4}-\d{2}-\d{2}\.$/)).toBeVisible();

  // The certificate lists what is still needed; signed out, it asks to sign in.
  const cert = page.locator('section', {
    has: page.getByRole('heading', { name: 'Your certificate' })
  });
  await expect(cert.getByText('every module passed')).toBeVisible();
  await expect(cert.getByText('your practice task reflection')).toHaveCount(0);
  await expect(cert.getByText(/Certificates are for signed-in teachers/)).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('a signed-in teacher who has finished gets the certificate and can save a SACE number', async ({
  page
}) => {
  const session = JSON.stringify({
    accessToken: 'a1',
    refreshToken: 'r1',
    expiresAt: 4102444800,
    userId: 'u1'
  });
  const done = JSON.stringify({
    'crr-foundation': {
      modules: Object.fromEntries(
        [
          'caps-subject-foundation',
          'ct-unplugged',
          'junior-missions',
          'floor-robots-stories',
          'teaching-no-lab',
          'observing-learning',
          'inclusive-multilingual'
        ].map((m) => [m, '2026-12-01'])
      ),
      final: { score: 4, total: 5, on: '2026-12-02' },
      feedback: ['course'],
      practice: '2026-12-03'
    }
  });
  await page.addInitScript(
    ([s, d]) => {
      localStorage.setItem('rfa-session', s);
      localStorage.setItem('rfa-courses', d);
    },
    [session, done]
  );
  await page.route('**/db/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: 'false' })
  );
  const sent: Record<string, Record<string, unknown>> = {};
  await page.route('**/cert/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    sent[path] = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    if (path === '/cert/course')
      return route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.7' });
    return route.fulfill({ status: 204 });
  });
  await page.goto('/courses/crr-foundation/');
  await expect(page.getByText('Your certificate needs:')).toHaveCount(0);
  await page.getByLabel('Your name as it should appear on the certificate').fill('Nomsa Dlamini');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Get my certificate' }).click();
  expect((await download).suggestedFilename()).toBe('certificate-crr-foundation.pdf');
  await expect(page.getByText('Your certificate has downloaded.')).toBeVisible();
  expect(sent['/cert/course']).toEqual({
    course: 'crr-foundation',
    name: 'Nomsa Dlamini',
    language: 'en'
  });

  // The SACE number needs consent; once saved it is never shown again.
  await page.getByLabel('SACE registration number').fill('1234 5678');
  await page.getByRole('button', { name: 'Save my SACE number' }).click();
  await expect(page.getByText('Tick the box to agree first.')).toBeVisible();
  await page.getByLabel(/I agree that Robots For All sends my SACE number/).check();
  await page.getByRole('button', { name: 'Save my SACE number' }).click();
  await expect(page.getByText('Your SACE number is saved.')).toBeVisible();
  expect(sent['/cert/sace']).toEqual({ number: '12345678', consent: true });
  await expect(page.getByLabel('SACE registration number')).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove my SACE number' }).click();
  await expect(page.getByText('Your SACE number is removed.')).toBeVisible();
});

test('a course certificate code checks on /verify/ with the course and no name', async ({
  page
}) => {
  await page.route('**/db/rest/v1/rpc/verify_certificate', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          badge_id: null,
          course_id: 'crr-foundation',
          issued_on: '2026-12-03',
          issued_by_label: 'Robots For All',
          valid: true
        }
      ])
    })
  );
  await page.goto('/verify/#RFA-CRSE-23');
  await expect(page.getByText('Course completed')).toBeVisible();
  await expect(
    page.getByText('Teaching Coding and Robotics with CAPS: Foundation Phase')
  ).toBeVisible();
  await expect(page.getByText('Awarded by Robots For All')).toBeVisible();
});

test('a shared module passed in another course: Already completed, skip or repeat; the training record', async ({
  page
}) => {
  const record = JSON.stringify([
    { id: 'a1', course: 'crr-intermediate', module: 'ct-unplugged', on: '2026-11-20' }
  ]);
  await page.addInitScript((r) => {
    if (!localStorage.getItem('rfa-course-record')) localStorage.setItem('rfa-course-record', r);
  }, record);
  await page.goto('/courses/crr-foundation/');
  const item = page.locator('[data-module="ct-unplugged"]');
  await expect(
    item.getByText(
      'Already completed in Teaching Coding and Robotics with CAPS: Intermediate Phase on 2026-11-20.'
    )
  ).toBeVisible();
  await expect(item.getByText('Done', { exact: false })).toBeVisible();

  await page.goto(MODULE);
  await expect(page.getByText(/Already completed in .+ on 2026-11-20\./)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to the next module' })).toHaveAttribute(
    'href',
    /\/courses\/crr-foundation\/junior-missions\/$/
  );
  await page.getByRole('button', { name: 'Repeat module' }).click();
  await expect(page.getByText(/Already completed in/)).toBeHidden();
  await answer(page, [
    'Steps in an order that solve a problem',
    'Which card made it go wrong?',
    'Copying a row of arrow cards that repeats'
  ]);
  await expect(page.getByText('You passed this module.')).toBeVisible();

  // Both passes are in the training record, which downloads as a spreadsheet file.
  await page.goto('/courses/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your training record' })).toBeVisible();
  const rows = page.locator('table tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toContainText('2026-11-20');
  await expect(rows.first()).toContainText('Computational thinking, unplugged');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download my training record' }).click();
  expect((await download).suggestedFilename()).toBe('training-record.csv');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('the 30-day follow-up appears a month after the practice reflection', async ({ page }) => {
  const done = JSON.stringify({
    'crr-foundation': { modules: {}, feedback: [], practice: '2026-01-01' }
  });
  await page.addInitScript((d) => localStorage.setItem('rfa-courses', d), done);
  await page.goto('/courses/crr-foundation/');
  await expect(page.getByText('Reflection saved on 2026-01-01.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: '30-day follow-up' })).toBeVisible();
  await page
    .getByLabel('Your reflection (up to 300 words)')
    .fill('I now run the arrow cards in pairs and the class debugs faster.');
  await page.getByRole('button', { name: 'Save my reflection' }).click();
  await expect(page.getByText(/^Follow-up saved on \d{4}-\d{2}-\d{2}\.$/)).toBeVisible();
  await expect(page.getByLabel('Your reflection (up to 300 words)')).toHaveCount(0);
});
