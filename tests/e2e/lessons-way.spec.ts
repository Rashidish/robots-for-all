import { expect, test } from './fixtures';

// Learn your way on a 360 px phone (docs/specs/learn-your-way.md LW-1, LW-2, LW-4, LW-6, acceptance
// 1 and 3): For School and For You side by side, each with its line; choosing For You shows the
// lessons by level with time, cost and what you need, never a grade or CAPS; the switch and the
// choice survive a reload.
test('For School and For You lead into the same lessons', async ({ page }) => {
  await page.goto('/lessons/');
  const school = page.getByTestId('way-school');
  const you = page.getByTestId('way-you');
  await expect(school).toContainText('By grade, with CAPS');
  await expect(you).toContainText('By level, interest and time, at your own pace');
  const [a, b] = await Promise.all([school.boundingBox(), you.boundingBox()]);
  expect(a?.y).toBe(b?.y);
  // Before a choice the page reads as before: the lessons by grade, with filters.
  await expect(page.locator('[data-lesson]').first()).toBeVisible();
  await expect(page.getByTestId('for-you')).toBeHidden();

  await you.click();
  const forYou = page.getByTestId('for-you');
  await expect(forYou).toBeVisible();
  await expect(page.locator('#for-school')).toBeHidden();
  await expect(forYou.getByRole('heading', { name: 'Explorer', level: 2 })).toBeVisible();
  const card = forYou.locator('[data-you-lesson="p2-motor-01"]');
  await expect(card).toContainText('A micro:bit and a motor board');
  await expect(card).not.toContainText('Grade');
  await expect(forYou).not.toContainText('CAPS');
  await expect(you).toHaveAttribute('aria-current', 'true');
  // The way line hides once chosen: the buttons become a two-part switch.
  await expect(you.getByText('By level, interest and time, at your own pace')).toBeHidden();

  await page.reload();
  await expect(page.getByTestId('for-you')).toBeVisible();
  await school.click();
  await expect(page.locator('[data-lesson]').first()).toBeVisible();
  await expect(page.getByTestId('for-you')).toBeHidden();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

// LW-3, LW-17 (acceptance 2): a parent with no school opens on For You before choosing; a choice
// goes to their profile as well as the phone, and only the way is sent.
test('a parent opens on For You and the choice reaches the profile', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const saved: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/my_lesson_way')
      return reply({ chosen: null, default: 'you' });
    if (url.pathname === '/db/rest/v1/rpc/set_my_lesson_way') {
      saved.push(route.request().postDataJSON());
      return reply(null);
    }
    return reply([]);
  });
  await page.goto('/lessons/');
  await expect(page.getByTestId('for-you')).toBeVisible();
  await expect(page.getByTestId('way-you')).toHaveAttribute('aria-current', 'true');
  await page.getByTestId('way-school').click();
  await expect(page.locator('[data-lesson]').first()).toBeVisible();
  await expect.poll(() => saved).toEqual([{ p_way: 'school' }]);
});

// LW-5: Junior's pair on the Junior Build page. Grade R–2 lists the lessons by grade; Ages 5–8
// lists the same lessons with no grade shown; the choice is the Lessons page's.
test('Junior has Grade R–2 and Ages 5–8', async ({ page }) => {
  await page.goto('/junior/build/');
  await expect(page.getByTestId('way-school')).toContainText('Grade R–2');
  await expect(page.getByTestId('way-you')).toContainText('Ages 5–8');
  await expect(page.getByRole('heading', { name: 'Grade R', level: 2 })).toBeVisible();
  await expect(page.getByTestId('junior-ages')).toBeHidden();

  await page.getByTestId('way-you').click();
  const ages = page.getByTestId('junior-ages');
  await expect(ages).toBeVisible();
  await expect(ages.getByRole('link', { name: 'What is a robot?' })).toBeVisible();
  await expect(ages).not.toContainText('Grade');
  await expect(page.locator('#junior-grades')).toBeHidden();

  // The same choice opens the Lessons page on For You (a grown-up leaves Junior first, JT-15).
  await page.evaluate(() => localStorage.removeItem('rfa-junior-stay'));
  await page.goto('/lessons/');
  await expect(page.getByTestId('for-you')).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

// LW-17: the learning style on the account page is the same setting: signed out it hides; a
// parent sees their default, and choosing *I follow school grades* opens Lessons on For School.
test('the learning style on the account page sets the way into lessons', async ({ page }) => {
  await page.goto('/account/');
  await expect(page.locator('[data-learning-style]')).toBeHidden();

  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const saved: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/my_lesson_way')
      return reply({ chosen: null, default: 'you' });
    if (url.pathname === '/db/rest/v1/rpc/set_my_lesson_way') {
      saved.push(route.request().postDataJSON());
      return reply(null);
    }
    return reply([]);
  });
  await page.goto('/account/');
  const style = page.locator('[data-learning-style]');
  await expect(style).toBeVisible();
  await expect(page.getByTestId('style-you')).toBeChecked();
  await page.getByLabel('I follow school grades').check();
  await expect.poll(() => saved).toEqual([{ p_way: 'school' }]);
  await page.goto('/lessons/');
  await expect(page.getByTestId('way-school')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('for-you')).toBeHidden();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

// LW-12 (acceptance 5): For You's filters combine; *Phone only* leaves only lessons that need no
// board, and the kit choice is remembered on the phone.
test('For You filters by interest, time, what you have and cost', async ({ page }) => {
  await page.goto('/lessons/');
  await page.getByTestId('way-you').click();
  const forYou = page.getByTestId('for-you');
  const shown = forYou.locator('[data-you-facts]:visible');
  const all = await shown.count();

  await page.getByTestId('you-filter-kit').selectOption({ label: 'Phone only' });
  for (const facts of await shown.evaluateAll((els) =>
    els.map((e) => JSON.parse((e as HTMLElement).dataset['youFacts'] ?? '{}') as { kit: string })
  ))
    expect(['cardboard', 'phone']).toContain(facts.kit);
  expect(await shown.count()).toBeLessThan(all);
  await expect(forYou.locator('[data-you-lesson="p2-motor-01"]')).toBeHidden();

  // No lesson takes 15 minutes or less yet: the page says so instead of showing an empty list.
  await page.getByTestId('you-filter-time').selectOption({ label: '15 minutes' });
  await expect(page.getByText('No lessons match. Try fewer filters.')).toBeVisible();
  await expect(forYou.getByRole('heading', { level: 2 })).toHaveCount(0);

  await page.getByTestId('you-filter-time').selectOption({ label: 'Any' });
  await page.getByTestId('you-filter-interest').selectOption({ label: 'Animals' });
  await expect(forYou.locator('[data-you-lesson="p1-crank-01"]')).toBeVisible();
  await expect(forYou.locator('[data-you-lesson="p1-gear-01"]')).toBeHidden();

  await page.reload();
  await expect(page.getByTestId('you-filter-kit')).toHaveValue('phone');
  await expect(page.getByTestId('you-filter-interest')).toHaveValue('');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

// LW-10 (acceptance 4): Where should I start? with *9 to 12, never, cardboard only* suggests
// Explorer and a cardboard lesson; only the level and the kit reach the profile, and the kit sets
// For You's filter. The suggestion shows again after a reload.
test('Where should I start? suggests a level and a first lesson', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const saved: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/my_lesson_way')
      return reply({ chosen: 'you', default: 'you', level: null, kit: null });
    if (url.pathname === '/db/rest/v1/rpc/set_my_start') {
      saved.push(route.request().postDataJSON());
      return reply(null);
    }
    return reply([]);
  });
  await page.goto('/lessons/');
  await page.getByTestId('way-you').click();
  await page.getByTestId('start-open').click();
  const quiz = page.locator('[data-start-form]');
  await quiz.getByLabel('9 to 12').check();
  await quiz.getByLabel('Never').check();
  await quiz.getByLabel('Cardboard only').check();
  await page.getByRole('button', { name: 'Show me where to start' }).click();

  const result = page.getByTestId('start-result');
  await expect(result).toContainText('Start at Explorer.');
  const href = await result.getByRole('link').first().getAttribute('href');
  const id = href?.match(/\/lessons\/([^/]+)\//)?.[1] ?? '';
  const card = page.locator(`#for-you [data-level="explorer"] [data-you-lesson="${id}"]`);
  await expect(card).toHaveCount(1);
  expect(await card.getAttribute('data-you-facts')).toContain('"kit":"cardboard"');
  await expect(page.getByTestId('you-filter-kit')).toHaveValue('cardboard');
  await expect.poll(() => saved).toEqual([{ p_level: 'explorer', p_kit: 'cardboard' }]);

  await page.reload();
  await expect(page.getByTestId('start-result')).toContainText('Start at Explorer.');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

// LW-11: test out of a level from its lessons' checks. Builder's lessons have them today: getting
// one wrong of five still passes, and you start at Maker; two wrong does not.
test('test out of Builder to start at Maker', async ({ page }) => {
  await page.goto('/lessons/');
  await page.getByTestId('way-you').click();
  await expect(page.getByTestId('test-out-explorer')).toHaveCount(0);
  await page.getByTestId('test-out-builder').click();
  const form = page.locator('[data-level="builder"] [data-test-out-form]');
  const answers = JSON.parse((await form.getAttribute('data-answers')) ?? '[]') as number[];
  expect(answers.length).toBe(5);
  const answer = async (wrong: number) => {
    for (const [i, right] of answers.entries()) {
      const choices = form.locator(`input[name="q${i}"]`);
      await choices.nth(i < wrong ? (right === 0 ? 1 : 0) : right).check();
    }
    await form.getByRole('button', { name: 'Check my answers' }).click();
  };
  await answer(2);
  await expect(page.getByText('Not yet. Start with Builder and try again later.')).toBeVisible();
  await answer(1);
  await expect(page.getByText('Well done: you can start at Maker.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('rfa-you-start-v1'))).toBe('maker');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

// LW-14: learning paths under their level in For You; a path page lists its lessons in order,
// with its level and what you need, never a grade or CAPS.
test('a learning path leads through its lessons in order', async ({ page }) => {
  await page.goto('/lessons/');
  await page.getByTestId('way-you').click();
  const builderPaths = page.getByTestId('paths-builder');
  await expect(builderPaths).toBeVisible();
  await builderPaths.getByRole('link', { name: 'Build a robot pet in 6 sessions' }).click();
  await expect(page).toHaveURL(/\/paths\/robot-pet\/$/);
  await expect(page.getByTestId('path-facts')).toContainText('Level: Builder');
  await expect(page.getByTestId('path-facts')).toContainText('You need: Cardboard only');
  const steps = page.getByTestId('path-lessons').locator('[data-path-lesson]');
  await expect(steps).toHaveCount(6);
  await expect(steps.first()).toHaveAttribute('data-path-lesson', 'p1-wheel-01');
  // Its own badge (LW-15).
  const badge = page.getByTestId('path-badge');
  await expect(badge).toContainText('Robot pet maker');
  const art = await page.request.get('/badges/path-robot-pet.svg');
  expect(art.ok()).toBe(true);
  await expect(page.locator('main')).not.toContainText('Grade');
  await expect(page.locator('main')).not.toContainText('CAPS');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a learner sees how far through a path they are (LW-15)', async ({ page }) => {
  // Not signed in: no progress bar.
  await page.goto('/paths/robot-pet/');
  await expect(page.getByTestId('path-progress')).toBeHidden();

  // A learner on this phone with the first two lessons done (from the badge wall's copy).
  const sheets = (await (await page.request.get('/sheets.json')).json()) as {
    sheets: Record<string, { lesson: string; lang: string; sections: { steps: number }[] }>;
  };
  const record = (lesson: string) => {
    const [code, s] = Object.entries(sheets.sheets).find(
      ([, v]) => v.lesson === lesson && v.lang === 'en'
    ) ?? ['', { sections: [] }];
    return {
      lesson_id: lesson,
      sheet_code: code,
      // Every box: one per section plus its numbered steps (sheetBoxes).
      steps_done: s.sections.reduce((n, x) => n + 1 + x.steps, 0),
      i_can: [true, true],
      built_working: true,
      recorded_at: '2026-12-19T10:00:00Z'
    };
  };
  const records = [record('p1-wheel-01'), record('p1-lever-01')];
  await page.evaluate((recs) => {
    sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id: 'l-1', at: Date.now() }));
    localStorage.setItem(
      'rfa-badge-wall-l-1',
      JSON.stringify({ awards: [], grade: 5, records: recs, seenAt: null })
    );
  }, records);
  await page.reload();
  const progress = page.getByTestId('path-progress');
  await expect(progress).toBeVisible();
  await expect(progress).toContainText('2 of 6 lessons done');
  await expect(progress.locator('progress')).toHaveAttribute('max', '6');
  const step = (id: string) => page.locator(`[data-path-lesson="${id}"]`);
  await expect(step('p1-wheel-01').locator('[data-mark-done]')).toBeVisible();
  await expect(step('p1-cam-01').locator('[data-mark-next]')).toBeVisible();
  await expect(step('p1-crank-01').locator('[data-mark-next]')).toBeHidden();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the ways in are buttons under Make with parts you have, which opens the parts list', async ({
  page
}) => {
  await page.goto('/lessons/');
  const goto = page.getByRole('group', { name: 'More ways in' });
  await expect(
    goto.getByRole('link', { name: 'Make a class kit for several lessons' })
  ).toBeVisible();
  const parts = page.getByText('Make with parts you have');
  await expect(parts).toBeVisible();
  const box = await parts.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  const below = await goto.boundingBox();
  expect(below?.y ?? 0).toBeGreaterThan((box?.y ?? 0) + (box?.height ?? 0) - 1);
  await parts.click();
  await expect(page.locator('details.have fieldset')).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a family project shows both roles together, and is tagged in For You and on its path (LW-18)', async ({
  page
}) => {
  await page.goto('/lessons/p1-crank-01/');
  const roles = page.getByTestId('family-roles');
  await expect(roles.getByRole('heading', { name: 'Build it as a family' })).toBeVisible();
  await expect(roles.getByRole('heading', { name: 'The younger one' })).toBeVisible();
  await expect(roles.getByRole('heading', { name: 'The older one (or a grown-up)' })).toBeVisible();
  await expect(roles).toContainText('Turn the crank to make the head nod');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // A lesson without family roles has no box.
  await page.goto('/lessons/p2-mcu-01/');
  await expect(page.getByTestId('family-roles')).toHaveCount(0);

  await page.goto('/paths/robot-pet/');
  await expect(page.getByText('Family project')).toBeVisible();

  await page.goto('/lessons/');
  await page.getByTestId('way-you').click();
  const card = page.getByTestId('for-you').locator('[data-you-lesson="p1-crank-01"]');
  await expect(card.getByText('Family project')).toBeVisible();
});
