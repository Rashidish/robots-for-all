// Paths for groups (learn your way LW-16, step LW-c3): a club leader picks a learning path for
// their group instead of a grade, and the group's learner sees the path's next lesson first.
import { expect, type Page, test } from './fixtures';

type Call = { fn: string; body: unknown };

async function adultSignedIn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
}

test('a club leader picks a path for their group; school classes keep grades', async ({ page }) => {
  await adultSignedIn(page);
  const calls: Call[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    switch (url.pathname) {
      case '/db/rest/v1/adults':
        return reply([{ display_name: 'Coach Nomsa' }]);
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: 'o1',
              name: 'Saturday Robot Club',
              kind: 'club',
              verified_at: '2026-11-25'
            }
          },
          {
            role: 'admin',
            organisations: {
              id: 'o2',
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-11-25'
            }
          }
        ]);
      case '/db/rest/v1/classes':
        return reply(
          url.searchParams.get('select') === 'path_id'
            ? [{ path_id: null }]
            : [
                {
                  id: 'c1',
                  organisation_id: 'o1',
                  name: 'Club group',
                  grade_band: 'mixed',
                  language: 'en',
                  class_code: 'BCDFGH',
                  enrol_token: 'f'.repeat(32)
                },
                {
                  id: 'c2',
                  organisation_id: 'o2',
                  name: 'Grade 5B',
                  grade_band: '5-6',
                  language: 'en',
                  class_code: 'BCDFGJ',
                  enrol_token: 'e'.repeat(32)
                }
              ]
        );
      default:
        return reply(rpc ? null : []);
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Club group' }).click();
  const panel = page.getByTestId('class-path');
  await expect(panel).toHaveCount(1);
  await panel.locator('summary').click();
  await panel.getByLabel('Path').selectOption({ label: 'Build a robot pet in 6 sessions' });
  await panel.getByRole('button', { name: 'Save path' }).click();
  await expect(panel.getByText('Saved. Learners see it next time')).toBeVisible();
  expect(calls).toContainEqual({
    fn: 'set_class_path',
    body: { p_class: 'c1', p_path: 'robot-pet' }
  });
  await expect(panel.getByRole('link', { name: "See the path's lessons" })).toHaveAttribute(
    'href',
    '/paths/robot-pet/'
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test("a learner in the group sees the path's next lesson first", async ({ page }) => {
  const LEARNER = '00000000-0000-4000-8000-0000000000c3';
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
      steps_done: s.sections.reduce((n, x) => n + 1 + x.steps, 0),
      i_can: [true, true],
      built_working: true,
      recorded_at: '2026-12-19T10:00:00Z'
    };
  };
  const records = [record('p1-wheel-01'), record('p1-lever-01')];
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith('/my_group_paths')
      ? [{ path_id: 'robot-pet' }]
      : path.endsWith('/sheet_records') &&
          new URL(route.request().url()).searchParams.get('select')?.startsWith('lesson_id')
        ? records
        : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
  });
  await page.route('**/cert/**', (route) =>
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
          nickname: 'Lwazi K',
          avatar: 'rocket',
          token: 'learner.token.sig',
          expiresAt: Math.floor(Date.now() / 1000) + 86400
        });
        tx.oncomplete = () => resolve();
      };
    });
    sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
  }, LEARNER);
  await page.goto('/me/');

  const card = page.getByRole('region', { name: 'Build a robot pet in 6 sessions' });
  await expect(card).toContainText("Your group's path");
  await expect(card).toContainText('2 of 6 lessons done');
  await expect(card.getByRole('link', { name: /^Next: / })).toHaveAttribute(
    'href',
    '/lessons/p1-cam-01/'
  );
  // It comes before the lesson to continue and the tiles.
  const box = await card.boundingBox();
  const tiles = await page.getByRole('navigation', { name: 'Where to go' }).boundingBox();
  expect(box?.y ?? 0).toBeLessThan(tiles?.y ?? 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // No signal next time (the database can't be reached): the phone kept which path and the
  // records, so the card still shows.
  await page.unroute('**/db/**');
  await page.route('**/db/**', (route) => route.abort('internetdisconnected'));
  await page.reload();
  await expect(page.getByRole('region', { name: 'Build a robot pet in 6 sessions' })).toContainText(
    '2 of 6 lessons done'
  );
});

test('a club makes a group by ages, not grades, and sees progress by level (LW-19)', async ({
  page
}) => {
  await adultSignedIn(page);
  const calls: Call[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    if (rpc === 'create_class') return reply('c9');
    switch (url.pathname) {
      case '/db/rest/v1/adults':
        return reply([{ display_name: 'Coach Nomsa' }]);
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: 'o1',
              name: 'Saturday Robot Club',
              kind: 'club',
              verified_at: '2026-11-25'
            }
          }
        ]);
      case '/db/rest/v1/classes':
        return reply([
          {
            id: 'c1',
            organisation_id: 'o1',
            name: 'Juniors',
            grade_band: 'mixed',
            age_from: 9,
            age_to: 12,
            language: 'en',
            class_code: 'BCDFGH',
            enrol_token: 'f'.repeat(32)
          }
        ]);
      case '/db/rest/v1/class_learners':
        return reply([{ learner_id: 'l1', learners: { nickname: 'Lwazi' } }]);
      default:
        return reply(rpc ? null : []);
    }
  });

  await page.goto('/account/');
  // The group shows its ages, not a grade band.
  await expect(page.locator('summary', { hasText: 'Juniors · Ages 9 to 12' })).toBeVisible();
  // A new group asks for ages; there is no grade band to pick.
  await expect(page.locator('[id^="cls-band-"]')).toHaveCount(0);
  await page.getByLabel('From age').first().fill('13');
  await page.getByLabel('To age').first().fill('15');
  await page.getByLabel('Class name (for example Grade 4B Robotics)').fill('Seniors');
  await page.getByRole('button', { name: 'Make the class' }).click();
  await expect.poll(() => calls.map((c) => c.fn)).toContain('set_class_ages');
  expect(calls).toContainEqual({
    fn: 'create_class',
    body: { p_org: 'o1', p_name: 'Seniors', p_grade_band: 'mixed', p_language: 'en' }
  });
  expect(calls).toContainEqual({
    fn: 'set_class_ages',
    body: { p_class: 'c9', p_from: 13, p_to: 15 }
  });

  // Progress is by level for a club.
  await page.locator('summary', { hasText: 'Juniors' }).click();
  await page.getByTestId('class-progress').first().locator('summary').click();
  const filter = page.getByLabel('Level');
  await expect(filter).toBeVisible();
  await expect(filter.locator('option', { hasText: 'Explorer' })).toHaveCount(1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
