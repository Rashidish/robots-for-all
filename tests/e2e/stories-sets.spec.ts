// Junior stories sets (spec docs/specs/junior-stories.md S-5, step 5) on a 360 px phone: a teacher
// sets stories for a class; a learner signed in on the phone sees them first. /db/ is faked.
import { expect, test } from './fixtures';

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

test.describe('Junior stories sets (step 5)', () => {
  test('a teacher sets two stories for a class, with the scene for My morning', async ({
    page
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        'rfa-session',
        JSON.stringify({
          accessToken: 'a1',
          refreshToken: 'r1',
          expiresAt: 4102444800,
          userId: 'u1'
        })
      )
    );
    const saved: unknown[] = [];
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
                name: 'Grade 1 Bees',
                grade_band: 'R-2',
                language: 'en',
                class_code: 'BCDFGH',
                enrol_token: 'f'.repeat(32)
              }
            ])
          );
        case '/db/rest/v1/class_story_sets':
          return route.fulfill(json([{ story_id: 'say-no', scene: null }]));
        case '/db/rest/v1/rpc/set_class_stories':
          saved.push(route.request().postDataJSON());
          return route.fulfill(json(null));
        default:
          return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
      }
    });
    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Grade 1 Bees' }).click();
    await page.locator('summary', { hasText: 'Junior stories set for them' }).click();
    await expect(page.getByLabel('6. Say no, tell a grown-up')).toBeChecked();
    await page.getByLabel('3. My morning').check();
    await page
      .getByRole('listitem')
      .filter({ hasText: '3. My morning' })
      .getByLabel('Scene')
      .selectOption({ label: 'City street' });
    await page.getByRole('button', { name: 'Save the stories' }).click();
    await expect(page.getByText(/^Saved\. Your learners see them/)).toBeVisible();
    expect(saved).toEqual([
      {
        p_class: 'c1',
        p_stories: [
          { story: 'my-morning', scene: 'city' },
          { story: 'say-no', scene: 'city' }
        ]
      }
    ]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('a signed-in learner sees the set stories first, and works offline after', async ({
    page,
    context
  }) => {
    const asked: string[] = [];
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      asked.push(`${url.pathname} ${route.request().headers()['authorization'] ?? ''}`);
      if (url.pathname === '/db/rest/v1/rpc/my_story_sets')
        return route.fulfill(json([{ story_id: 'my-morning', scene: 'city' }]));
      if (url.pathname === '/db/rest/v1/rpc/my_voices') return route.fulfill(json(false));
      return route.fulfill(json(null));
    });
    await page.goto('/class/');
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('rfa-learners', 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('sessions', 'readwrite');
          tx.objectStore('sessions').put({
            learnerId: 'k1',
            nickname: 'Thandi R',
            avatar: 'rocket',
            token: 'kid.token.sig',
            expiresAt: Math.floor(Date.now() / 1000) + 86400
          });
          tx.oncomplete = () => resolve();
        };
      });
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id: 'k1', at: Date.now() }));
    });
    await page.goto('/code/junior/stories/');
    const picker = page.getByRole('group', { name: 'Choose a story' }).getByRole('button');
    await expect(picker.first()).toHaveAccessibleName(/^Set for you: 3\. My morning/);
    await expect(picker.first()).toHaveAttribute('aria-pressed', 'true');
    // The scene the teacher chose.
    await expect(page.getByRole('button', { name: 'City street' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(asked).toContain('/db/rest/v1/rpc/my_story_sets Bearer kid.token.sig');
    // Voices off for this child: the microphone card says to ask a grown-up.
    await expect(page.getByText('Ask your grown-up to switch this on.')).toBeVisible();

    // Offline, the sets are remembered.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.reload();
    await context.setOffline(true);
    await page.reload();
    await expect(picker.first()).toHaveAccessibleName(/^Set for you: 3\. My morning/);
    await context.setOffline(false);
  });
});
