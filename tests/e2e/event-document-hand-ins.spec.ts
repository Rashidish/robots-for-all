// Event builder EV-89 (EV-SF-c2; migration 0425): a learner hands in their project's documents
// before the event from Me (pages as photos, the abstract typed in, the declaration ticked;
// permission letters shown on the day only), and the organiser sees them beside the ticks at
// project approval. /db/ and /files/ are faked; the database checks every rule (packages/db
// event-document-hand-ins tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const LEARNER = '33333333-3333-4333-8333-333333333333';
const COMP = '55555555-5555-4555-8555-555555555555';
const STAND = '66666666-6666-4666-8666-666666666666';
const DOCS = [
  { id: 'd1', kind: 'journal', name: null, where_needed: false, way: 'pages' },
  { id: 'd2', kind: 'abstract', name: null, where_needed: false, way: 'text' },
  { id: 'd3', kind: 'plagiarism', name: null, where_needed: false, way: 'declaration' },
  { id: 'd4', kind: 'permission', name: null, where_needed: true, way: 'on_the_day' }
];

async function signIn(page: Page) {
  const calls: { url: string; body: Record<string, unknown> | null }[] = [];
  const uploads: string[] = [];
  await page.route('**/db/rest/v1/**', (route) => {
    const url = route.request().url();
    const body = route.request().postData();
    calls.push({ url, body: body ? JSON.parse(body) : null });
    const reply = url.endsWith('/events_with_my_documents')
      ? [COMP]
      : url.endsWith('/my_project_documents')
        ? {
            id: COMP,
            name: 'School Science Fair',
            open: true,
            closes_at: '2099-02-08T21:59:00Z',
            documents: DOCS,
            projects: [
              {
                id: STAND,
                name: 'Solar oven',
                team: 'Sunny',
                handed: { d3: { version: 1, at: '2026-12-20T10:00:00Z' } }
              }
            ]
          }
        : url.endsWith('/hand_in_stand_document')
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

const jpeg = (page: Page) =>
  page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 480;
    const g = c.getContext('2d');
    if (!g) throw new Error('no canvas');
    g.fillStyle = '#eee';
    g.fillRect(0, 0, 640, 480);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
    return [...new Uint8Array(await (blob as Blob).arrayBuffer())];
  });

test("a learner hands in their project's documents from Me", async ({ page }) => {
  const { calls, uploads } = await signIn(page);
  await page.goto('/me/');
  await page.getByRole('link', { name: "Hand in your project's documents" }).click();
  await expect(page).toHaveURL(new RegExp(`/competitions/documents/\\?c=${COMP}$`));
  await expect(page.getByRole('heading', { name: 'Solar oven' })).toBeVisible();
  const rows = page.getByTestId('doc-row');
  await expect(rows.filter({ hasText: 'Permission letters' })).toContainText('Bring it on the day');
  await expect(rows.filter({ hasText: 'Plagiarism declaration' })).toContainText(
    'Handed in: version 1'
  );
  await expect(
    rows.filter({ hasText: 'Permission letters' }).getByRole('button', { name: 'Hand in' })
  ).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // The journal: one page photographed.
  await rows
    .filter({ hasText: 'Project journal' })
    .getByRole('button', { name: 'Hand in' })
    .click();
  const form = page.getByTestId('doc-hand-in');
  await form.locator('input[type=file]:not([capture])').setInputFiles({
    name: 'page.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(await jpeg(page))
  });
  await expect(form.getByText('Pages: 1')).toBeVisible();
  await form.getByRole('button', { name: 'Hand it in' }).click();
  await expect.poll(() => uploads.length, { timeout: 15_000 }).toBe(1);
  expect(calls.find((c) => c.url.endsWith('/hand_in_stand_document'))?.body).toMatchObject({
    p_stand: STAND,
    p_document: 'd1',
    p_abstract: null,
    p_declared: null,
    p_files: 1
  });

  // The abstract: typed in, counted, no files.
  await rows.filter({ hasText: 'Abstract' }).getByRole('button', { name: 'Hand in' }).click();
  await page.getByLabel('Your abstract').fill('We built an oven from a box and foil.');
  await expect(page.getByText('9 of 250 words')).toBeVisible();
  await page.getByRole('button', { name: 'Hand it in' }).click();
  await expect
    .poll(() => calls.filter((c) => c.url.endsWith('/hand_in_stand_document')).length)
    .toBe(2);
  expect(calls.filter((c) => c.url.endsWith('/hand_in_stand_document'))[1]?.body).toMatchObject({
    p_document: 'd2',
    p_abstract: 'We built an oven from a box and foil.',
    p_files: 0
  });
  expect(uploads).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('the organiser sees what a project handed in beside the ticks', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const KEY = `sub/${'a'.repeat(32)}/77777777-7777-4777-8777-777777777777`;
  await page.route('**/db/**', async (route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const reply =
      fn === 'exhibition'
        ? {
            id: COMP,
            name: 'School Science Fair',
            on: true,
            can_edit: true,
            can_judge: false,
            voting_open: false,
            published: false,
            bands_on: false,
            bands: [],
            bands_only: false,
            rubric_on: false,
            criteria: [],
            docs_on: true,
            documents: DOCS.map((d) => ({ ...d, way: undefined })),
            stands: [
              {
                id: STAND,
                name: 'Solar oven',
                place: null,
                about: null,
                team_id: null,
                team: null,
                mark: null,
                judges: null,
                votes: null,
                band: null,
                my_scores: null,
                docs: { d1: 'present' },
                handed: {
                  d1: {
                    submission: 'a'.repeat(32),
                    version: 2,
                    at: '2026-12-20T10:00:00Z',
                    pages: [KEY],
                    expected: 1,
                    abstract: null,
                    words: null,
                    declared: null
                  },
                  d2: {
                    submission: 'b'.repeat(32),
                    version: 1,
                    at: '2026-12-20T10:05:00Z',
                    pages: [],
                    expected: 0,
                    abstract: 'We built an oven from a box and foil.',
                    words: 9,
                    declared: null
                  }
                }
              }
            ],
            teams: []
          }
        : null;
    await route.fulfill({ json: reply });
  });
  await page.route('**/files/links', (route) =>
    route.fulfill({
      json: {
        links: {
          [KEY]: 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
        }
      }
    })
  );
  await page.goto(`/competitions/exhibition/?c=${COMP}`);
  const handed = page.getByTestId('doc-handed');
  await expect(handed.first()).toContainText('Handed in: version 2');
  await expect(handed.first()).toContainText('Pages: 1');
  await expect(handed.nth(1)).toContainText('We built an oven from a box and foil.');
  await handed.first().getByRole('button', { name: 'Show the pages' }).click();
  await expect(handed.first().getByRole('img', { name: 'Project journal 1' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
