// My page's four parts (all pages revamp APR-18, APR-d2): Print poster on the learner's own wall
// with the nickname only, "What I did lately" from records the phone already keeps, My
// certificates without a download, and later badges in grey behind See all. The learner's session
// is put on the phone directly; /db/ is faked.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const LEARNER = '33333333-3333-4333-8333-333333333333';
const TOKEN = 'learner.token.sig';

// Learner badges with words and pictures on the site: two earned, one next, the rest later.
const LATER = [
  'ai-trainer',
  'board-keeper',
  'builder-level',
  'cam-challenger',
  'dawn-to-dusk',
  'explorer-level',
  'fair-tester',
  'innovator-level',
  'lookout-guard',
  'lookout-player',
  'machine-explorer',
  'maker-level',
  'night',
  'python-builder',
  'python-editor'
];
// A school task handed in (the copy My page keeps for the hand-in screen).
const TASK = {
  allocation_id: 'a1',
  school: 'S',
  title: 'Crank task',
  topic: '',
  mode: 'individual',
  due_at: '2026-12-30T10:00:00Z',
  evidence: {},
  lesson_id: null,
  handed_in_version: 1,
  handed_in_at: '2026-12-24T10:00:00Z',
  late: false,
  locked: false,
  reopened: false
};
const index = {
  badges: [
    { id: 'first-build', rule: { kind: 'lessons_done', count: 1 } },
    { id: 'i-can', rule: { kind: 'all_ican', count: 1 } },
    { id: 'lever-master', rule: { kind: 'mechanism_done', mechanism: 'lever' } },
    ...LATER.map((id) => ({ id, rule: { kind: 'chapter_done', chapter: `ch-${id}` } }))
  ],
  lessons: [
    { id: 'p1-lever-01', phase: 1, mechanism: 'lever' },
    { id: 'p1-lever-02', phase: 1, mechanism: 'lever' }
  ],
  boxes: {}
};

async function signIn(page: Page) {
  await page.route('**/badges.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(index) })
  );
  await page.goto('/class/');
  const code = await page.evaluate(async () => {
    const sheets = (
      (await (await fetch('/sheets.json')).json()) as {
        sheets: Record<string, { lesson: string }>;
      }
    ).sheets;
    return Object.keys(sheets).find((c) => sheets[c]?.lesson === 'p1-lever-01') ?? '';
  });
  const record = {
    lesson_id: 'p1-lever-01',
    sheet_code: code,
    steps_done: 99,
    i_can: [true, true, true],
    built_working: true,
    recorded_at: '2026-12-20T10:00:00Z'
  };
  await page.route('**/db/rest/v1/**', (route) => {
    const url = route.request().url();
    const body = url.includes('/badge_awards')
      ? [
          { badge_id: 'first-build', awarded_at: '2026-12-21T10:00:00Z' },
          { badge_id: 'i-can', awarded_at: '2026-12-22T10:00:00Z' }
        ]
      : url.includes('/learners?')
        ? [{ grade: 5 }]
        : url.includes('/sheet_records')
          ? [record]
          : url.includes('/my_formal_tasks')
            ? [{ ...TASK, brief: '', partners: [], marks: null, duration_minutes: 30 }]
            : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
  });
  await page.route('**/cert/badges', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"awarded":[]}' })
  );
  await page.evaluate(
    async ({ id, token, task }) => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('rfa-learners', 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('sessions', 'readwrite');
          tx.objectStore('sessions').put({
            learnerId: id,
            nickname: 'Sipho',
            avatar: 'rocket',
            token,
            expiresAt: Math.floor(Date.now() / 1000) + 86400
          });
          tx.oncomplete = () => resolve();
        };
      });
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
      // A Nugget this learner got working, and a school task handed in: records the phone keeps.
      localStorage.setItem(
        'rfa-nugget-tries',
        JSON.stringify({
          [id]: {
            'big-square': {
              result: { tries: 2, works: true, short: false, maps: [], best: 5 },
              goals: [true, false, false],
              sent: true,
              starsAt: '2026-12-23T10:00:00Z'
            }
          }
        })
      );
      localStorage.setItem(`rfa-school-tasks:${id}`, JSON.stringify([task]));
    },
    { id: LEARNER, token: TOKEN, task: TASK }
  );
  await page.goto('/me/');
}

test.describe('My page (APR-d2)', () => {
  test('later badges in grey: the first 12, the rest behind See all', async ({ page }) => {
    await signIn(page);
    const wall = page.getByRole('region', { name: 'My badge wall' });
    await expect(wall.getByRole('heading', { name: 'Badges for later' })).toBeVisible();
    const later = wall.locator('#later-badges li');
    await expect(later).toHaveCount(12);
    const all = wall.getByRole('button', { name: 'See all (15)' });
    await expect(all).toHaveAttribute('aria-expanded', 'false');
    await all.focus();
    await page.keyboard.press('Enter');
    await expect(later).toHaveCount(15);
    await expect(wall.getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    // Later badges are pictures and words, not links: the wall's links stay the next badges.
    await expect(wall.getByRole('link')).toHaveCount(1);
  });

  test('Print poster on the learner’s wall, with the nickname only', async ({ page }) => {
    await signIn(page);
    await page.evaluate(() => {
      (window as unknown as { printed: number }).printed = 0;
      window.print = () => {
        (window as unknown as { printed: number }).printed += 1;
      };
    });
    const wall = page.getByRole('region', { name: 'My badge wall' });
    await wall.getByRole('button', { name: 'Print poster' }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed))
      .toBe(1);
    const poster = page.locator('.poster');
    await expect(poster.locator('h2')).toHaveText('Badges earned by Sipho');
    await expect(poster.locator('li')).toHaveCount(2);
  });

  test('What I did lately and My certificates, from what the phone keeps', async ({ page }) => {
    await signIn(page);
    const lately = page.getByRole('region', { name: 'What I did lately' });
    const items = lately.locator('li');
    await expect(items).toHaveCount(5);
    await expect(items.nth(0)).toContainText('Handed in Crank task');
    await expect(items.nth(1)).toContainText('Got the Nugget');
    await expect(items.nth(2)).toContainText('Earned the');
    await expect(items.nth(4)).toContainText('Finished Snapping crocodile');

    const certs = page.getByRole('region', { name: 'My certificates' });
    await expect(certs.locator('li')).toHaveCount(2);
    await expect(certs).toContainText('Ask a grown-up to download them.');
    // No download for the child: no buttons or links in the list.
    await expect(certs.getByRole('button')).toHaveCount(0);
    await expect(certs.getByRole('link')).toHaveCount(0);

    // No signal for account data: both open from the copies on this phone.
    await page.unroute('**/db/rest/v1/**');
    await page.route('**/db/rest/v1/**', (route) => route.abort('internetdisconnected'));
    await page.route('**/cert/badges', (route) => route.abort('internetdisconnected'));
    await page.reload();
    await expect(items).toHaveCount(5);
    await expect(certs.locator('li')).toHaveCount(2);
  });
});
