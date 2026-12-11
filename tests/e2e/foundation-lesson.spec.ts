// A foundation's own lesson for its members (foundations FO-c3; FO-12 to FO-14): a learner opens
// it through the lesson store, marks it finished, and still has it on the phone when the
// connection drops. Signed out, the page asks the reader to sign in.
import { expect, test } from '@playwright/test';

const LEARNER = '00000000-0000-4000-8000-0000000000c3';
const ID = 'f-abcde12345';
const LESSON = {
  id: ID,
  foundation: 'Ubuntu Robotics Trust',
  updated_at: '2026-12-11T08:00:00Z',
  front: {
    title: 'Bottle-top wheels',
    phase: 1,
    grades: [4, 5],
    duration_minutes: 40,
    parts: [{ item: 'bottle tops', qty: 4, substitute: 'card circles' }],
    safety: { adult_help: true, notes: ['Ask an adult to make the holes.'] }
  },
  body: '## Predict\n\nWhat will the wheels do?\n\n![Four bottle tops on two skewers](picture:wheels.webp)\n\n## Run\n\nRoll the car.',
  pictures: [
    { name: 'wheels.webp', url: '/lesson-store/picture/o/f-abcde12345/wheels.webp?e=1&s=a' }
  ],
  translations: [
    {
      lang: 'zu',
      words: { title: 'Amasondo ezivalo zamabhodlela' },
      body: '## Bikezela\n\nAmasondo azokwenzani?\n\n![Iziqongo ezine zamabhodlela](picture:wheels.webp)\n\n## Qalisa\n\nGingqa imoto.',
      stale: false
    }
  ]
};
// The smallest WebP: one white pixel.
const WEBP = Buffer.from('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=', 'base64');

test('a learner opens a foundation lesson, finishes it and keeps it offline', async ({ page }) => {
  let online = true;
  let finished = '';
  await page.route('**/lesson-store/**', (route) => {
    if (!online) return route.abort();
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith('/lesson-store/picture/'))
      return route.fulfill({ status: 200, contentType: 'image/webp', body: WEBP });
    if (path === `/lesson-store/lesson/${ID}`)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(LESSON)
      });
    if (path === '/lesson-store/mine')
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: ID }])
      });
    return route.fulfill({ status: 404, body: '' });
  });
  let reported = '';
  await page.route('**/db/rest/v1/rpc/report_foundation_lesson', (route) => {
    reported = route.request().postData() ?? '';
    return route.fulfill({ status: 204, body: '' });
  });
  await page.route('**/db/rest/v1/rpc/finish_foundation_lesson', (route) => {
    finished = route.request().postData() ?? '';
    return route.fulfill({ status: 204, body: '' });
  });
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

  await page.goto(`/foundation/lesson/?id=${ID}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Bottle-top wheels' })).toBeVisible();
  await expect(
    page.getByText('By Ubuntu Robotics Trust. Not reviewed by Robots For All.')
  ).toBeVisible();
  await expect(page.getByText('Grades 4–5 · 40 minutes')).toBeVisible();
  await expect(page.getByText('An adult must help with this lesson.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Predict' })).toBeVisible();
  const picture = page.getByRole('img', { name: 'Four bottle tops on two skewers' });
  await expect(picture).toHaveAttribute('src', /^data:image\/webp;base64,/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // The lesson in isiZulu, its pictures too, and back.
  await page.getByRole('button', { name: 'isiZulu' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Amasondo ezivalo zamabhodlela' })
  ).toHaveAttribute('lang', 'zu');
  await expect(page.getByRole('img', { name: 'Iziqongo ezine zamabhodlela' })).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Bottle-top wheels' })).toBeVisible();

  await page.getByRole('button', { name: 'I finished this lesson' }).click();
  await expect(page.getByRole('status')).toContainText('Well done!');
  expect(JSON.parse(finished)).toEqual({ p_lesson: ID });

  // Report a problem (FO-19): a learner picks a reason and writes nothing of their own.
  await page.getByText('Report a problem').click();
  await expect(page.getByLabel('Tell us more (optional)')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Something is unsafe' }).check();
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('Thank you. Your report was sent.')).toBeVisible();
  expect(JSON.parse(reported)).toEqual({ p_lesson: ID, p_reason: 'unsafe', p_note: null });

  // The connection drops: the copy on this phone opens.
  online = false;
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Bottle-top wheels' })).toBeVisible();
  await expect(
    page.getByText("You're offline. This is the copy saved on this phone.")
  ).toBeVisible();
  // The picture came with the copy.
  await expect(picture).toHaveAttribute('src', /^data:image\/webp;base64,/);
});

test('signed out, the page asks the reader to sign in', async ({ page }) => {
  await page.goto(`/foundation/lesson/?id=${ID}`);
  await expect(page.getByText('Sign in to open this lesson.', { exact: false })).toBeVisible();
  await page.goto('/foundation/lesson/?id=nope');
  await expect(page.getByText("This lesson can't be opened.", { exact: false })).toBeVisible();
});
