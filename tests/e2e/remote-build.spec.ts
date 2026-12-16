// Remote build challenges (submissions SUB-4d2, competitions §9): a learner hands in their
// team's build from their page (photos and notes, through the outbox), and a judge sees the
// team's latest hand-in beside the rubric. /db/ and /files/ are faked; the database checks the
// team, the dates and the switch (packages/db remote-builds tests).
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const LEARNER = '33333333-3333-4333-8333-333333333333';
const TEAM = '44444444-4444-4444-8444-444444444444';
const COMP = '55555555-5555-4555-8555-555555555555';
const BUILD = {
  team_id: TEAM,
  team: 'Bolts',
  competition_id: COMP,
  competition: 'Build a bridge at home',
  opens_at: '2026-01-01T00:00:00Z',
  closes_at: '2099-02-08T21:59:00Z',
  handed_in: 0
};

async function signIn(page: Page) {
  const calls: { url: string; body: unknown }[] = [];
  const uploads: string[] = [];
  await page.route('**/db/rest/v1/**', (route) => {
    const url = route.request().url();
    const body = route.request().postData();
    calls.push({ url, body: body ? JSON.parse(body) : null });
    const reply = url.endsWith('/my_remote_builds')
      ? [BUILD]
      : url.endsWith('/hand_in_competition')
        ? 1
        : url.endsWith('/face_blur_on')
          ? false
          : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(reply)
    });
  });
  await page.route('**/files/upload', (route) => {
    uploads.push(route.request().headers()['x-rfa-upload'] ?? '');
    return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/class/');
  await page.evaluate(
    async ({ id }) => {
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
    },
    { id: LEARNER }
  );
  return { calls, uploads };
}

test("a learner hands in their team's build from their page", async ({ page }) => {
  const { calls, uploads } = await signIn(page);
  await page.goto('/me/');
  await page.getByRole('link', { name: "Hand in your team's build" }).click();
  await expect(page).toHaveURL(/\/remote-build\/$/);
  await page.getByRole('link', { name: 'Build a bridge at home' }).click();
  await expect(page).toHaveURL(new RegExp(`/remote-build/#t=${TEAM}$`));
  await expect(page.getByRole('heading', { name: 'Build a bridge at home' })).toBeVisible();
  await expect(page.getByText(/Bolts · Due /)).toBeVisible();
  await expect(page.getByText('You hand in for your whole team.', { exact: false })).toBeVisible();
  // No video for judges, and no program in this part.
  await expect(page.getByRole('heading', { name: 'Your program' })).toHaveCount(0);
  const jpeg = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 480;
    const g = c.getContext('2d');
    if (!g) throw new Error('no canvas');
    g.fillStyle = '#8a6';
    g.fillRect(0, 0, 640, 480);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
    return [...new Uint8Array(await (blob as Blob).arrayBuffer())];
  });
  await page
    .locator('input[type=file]:not([capture])')
    .first()
    .setInputFiles({ name: 'bridge.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg) });
  await page.getByLabel('What did you make?').fill('A bridge of straws.');
  await page.getByRole('button', { name: 'Hand in' }).click();
  await expect.poll(() => uploads.length, { timeout: 15_000 }).toBe(1);
  const sent = calls.find((c) => c.url.endsWith('/hand_in_competition'));
  expect(sent?.body).toMatchObject({
    p_team: TEAM,
    p_files: 1,
    p_items: [{ type: 'notes', prompt: 'made', body: 'A bridge of straws.' }]
  });
  expect(calls.some((c) => c.url.endsWith('/rpc/hand_in'))).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('a judge sees the team’s latest hand-in and scores it once, without a run', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const KEY = `sub/${'a'.repeat(32)}/66666666-6666-4666-8666-666666666666`;
  const sent: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/judge_competition'))
      return reply([
        {
          id: COMP,
          name: 'Build a bridge at home',
          format: 'build_remote',
          opens_at: '2026-01-01T08:00:00Z',
          closes_at: '2099-01-01T17:00:00Z',
          two_judges: false,
          head: false,
          teams: [{ id: TEAM, name: 'Bolts', class: 'Grade 5A', members: ['Zee'] }]
        }
      ]);
    if (url.pathname.endsWith('/competition_hand_ins'))
      return reply([
        {
          team_id: TEAM,
          team: 'Bolts',
          submission_id: 'a'.repeat(32),
          version: 2,
          handed_in_at: '2026-12-10T10:00:00Z',
          items: [
            { id: 'i1', type: 'photo', key: KEY, description: 'Our bridge', body: null },
            { id: 'i2', type: 'notes', key: null, description: null, body: 'Straws and tape.' }
          ]
        }
      ]);
    if (url.pathname.endsWith('/competition_ai_first_scores'))
      return reply([
        {
          team_id: TEAM,
          works: 4,
          design: 3,
          explain: 5,
          teamwork: 2,
          total: 14,
          confidence: 0.55,
          needs_person: 'top3'
        }
      ]);
    if (url.pathname.endsWith('/save_judge_scores')) {
      sent.push(route.request().postDataJSON());
      return reply(1);
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.route('**/files/links', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ links: { [KEY]: '/files/get/photo-1' } })
    })
  );
  await page.route('**/files/get/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64'
      )
    })
  );
  await page.goto(`/competitions/judge/?c=${COMP}`);
  await expect(page.getByRole('heading', { name: 'Build a bridge at home' })).toBeVisible();
  await page.getByLabel('Team').selectOption({ label: 'Bolts (Grade 5A: Zee)' });
  const build = page.getByTestId('remote-build');
  await expect(build.getByText(/Latest hand-in: 2 · /)).toBeVisible();
  await expect(build.getByRole('img', { name: 'Our bridge' })).toBeVisible();
  await expect(build.getByText('Straws and tape.')).toBeVisible();
  // SUB-4d3: the AI's first score, provisional, and why a person must score this team.
  const ai = build.getByTestId('ai-first-score');
  await expect(ai.getByText('14/20')).toBeVisible();
  await expect(ai.getByText('55%')).toBeVisible();
  await expect(
    ai.getByText('A person must score this team: it is in the top three.')
  ).toBeVisible();
  await expect(ai.getByText(/Written by AI\. AI can be wrong\./)).toBeVisible();
  await expect(page.getByLabel('Run')).toHaveCount(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect(sent).toEqual([]);
});
