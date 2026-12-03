// Before-and-after checks and teacher confidence (impact reporting IR-5, spec §4.3, §4.4).
import { expect, test } from './fixtures';

const LEARNER = '11111111-1111-4111-8111-111111111111';
const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});

test.describe('before-and-after checks (IR-5)', () => {
  test('signed out: marked on the phone, the score is shown and not kept', async ({ page }) => {
    const db: string[] = [];
    await page.route('**/db/**', (route) => {
      db.push(route.request().url());
      return route.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
    });
    await page.goto('/lessons/p1-crank-01/');
    const before = page.getByRole('region', { name: 'Quick check before you start' });
    await expect(before).toBeVisible();
    await before.getByRole('button', { name: 'Mark my answers' }).click();
    await expect(before.getByRole('status')).toHaveText('Choose an answer for every question.');
    // The first choice of every question: questions 1 and 2 are right.
    for (const group of await before.getByRole('group').all())
      await group.getByRole('radio').first().check();
    await before.getByRole('button', { name: 'Mark my answers' }).click();
    await expect(before.getByRole('status')).toContainText('You got 2 out of 4.');
    await expect(before.getByRole('status')).toContainText('sign in on this phone first');
    expect(db.filter((u) => !u.includes('count_prints'))).toEqual([]);
    await expect(page.getByRole('region', { name: 'Quick check again' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('a learner on the phone: both scores go with the answer sheet record', async ({ page }) => {
    const posted: Record<string, unknown>[] = [];
    await page.route('**/db/rest/v1/sheet_records*', async (route) => {
      if (route.request().method() === 'POST') {
        posted.push(route.request().postDataJSON() as Record<string, unknown>);
        return route.fulfill({ status: 201, body: '' });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });
    await page.route('**/db/rest/v1/badge_awards*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    );
    await page.route('**/cert/badges', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"awarded":[]}' })
    );
    await page.goto('/class/');
    await page.evaluate(async (id) => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('rfa-learners', 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('sessions', 'readwrite');
          tx.objectStore('sessions').put({
            learnerId: id,
            nickname: 'Thandi R',
            avatar: 'rocket',
            token: 'learner.token.sig',
            expiresAt: Math.floor(Date.now() / 1000) + 86400
          });
          tx.oncomplete = () => resolve();
        };
      });
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
    }, LEARNER);

    await page.goto('/lessons/p1-crank-01/');
    const before = page.getByRole('region', { name: 'Quick check before you start' });
    for (const group of await before.getByRole('group').all())
      await group.getByRole('radio').first().check();
    await before.getByRole('button', { name: 'Mark my answers' }).click();
    await expect(before.getByRole('status')).toContainText('goes with your answer sheet');

    const after = page.getByRole('region', { name: 'Quick check again' });
    const right = [0, 0, 2, 1];
    const groups = await after.getByRole('group').all();
    for (const [i, group] of groups.entries())
      await group
        .getByRole('radio')
        .nth(right[i] ?? 0)
        .check();
    await after.getByRole('button', { name: 'Mark my answers' }).click();
    await expect(after.getByRole('status')).toContainText('You got 4 out of 4.');
    await expect(after.getByRole('status')).toContainText('Before the lesson you got 2.');

    await page.goto('/me/');
    await page.getByLabel(/Sheet code/).fill('p1-crank-01-81feed');
    await page.getByRole('button', { name: 'Find the sheet' }).click();
    const yes = page.getByRole('radio', { name: 'Yes' });
    for (let i = 0; i < (await yes.count()); i++) await yes.nth(i).check();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({
      learner_id: LEARNER,
      lesson_id: 'p1-crank-01',
      check_total: 4,
      check_before: 2,
      check_after: 4
    });
  });
});

test('teacher confidence: asked when due, answered once', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const answers: unknown[] = [];
  let due: string | null = 'start';
  await page.route('**/db/**', async (route) => {
    const fn = /\/rpc\/(\w+)$/.exec(new URL(route.request().url()).pathname)?.[1];
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'my_who') return reply([{ gender: 'female', age_band: null, province: null }]);
    if (fn === 'confidence_due') return reply(due);
    if (fn === 'answer_confidence') {
      answers.push(route.request().postDataJSON());
      due = null;
      return reply(null);
    }
    return reply(fn ? null : []);
  });
  await page.goto('/account/');
  const ask = page.getByRole('region', { name: 'Two quick questions for this term' });
  await expect(ask).toBeVisible();
  await ask.getByRole('group', { name: 'Teaching robotics' }).getByLabel('2').check();
  await ask
    .getByRole('group', { name: 'Teaching CAPS Coding and Robotics' })
    .getByLabel('4')
    .check();
  await ask.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Thank you.', { exact: true })).toBeVisible();
  expect(answers).toEqual([{ p_moment: 'start', p_teaching: 2, p_caps: 4 }]);
  await expect(ask).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Not now' })).toHaveCount(0);
});
