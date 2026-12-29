// Handing in a school task from the learner's page (submissions SUB-3b2): the screen asks only
// for what the task asks of this learner, photos from the camera only, the hand-in goes to
// hand_in_task against the allocation; once handed in and past the due date, Hand in is gone.
// /db/ and /files/ are faked.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const LEARNER = '33333333-3333-4333-8333-333333333333';
const ALLOC = '0b7f0d3c-5d1e-4c55-9a43-6f1c2c0a9e10';
const TASK = {
  allocation_id: ALLOC,
  school: 'Sizwe Primary',
  title: 'Crank rhino build',
  topic: 'Mechanisms',
  marks: 20,
  duration_minutes: 90,
  brief: 'Build a rhino whose head nods when you turn the crank.',
  rubric_id: null,
  evidence: { code: 'off', photos: { min: 0, max: 1 }, notes: 'required', answer_sheet: 'off' },
  language: 'en',
  opens_at: '2026-01-01T00:00:00Z',
  due_at: '2099-02-08T21:59:00Z',
  mode: 'individual',
  partners: [],
  handed_in_version: null,
  handed_in_at: null,
  late: null,
  locked: null,
  reopened: null,
  lesson_id: 'p1-crank-01'
};

async function signIn(page: Page, task: Record<string, unknown>) {
  const calls: { url: string; body: unknown }[] = [];
  await page.route('**/db/rest/v1/**', (route) => {
    const url = route.request().url();
    const body = route.request().postData();
    calls.push({ url, body: body ? JSON.parse(body) : null });
    const reply = url.endsWith('/my_formal_tasks')
      ? [task]
      : url.endsWith('/hand_in_task')
        ? [{ version: 1, late: false }]
        : url.endsWith('/face_blur_on')
          ? true
          : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(reply)
    });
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
  return calls;
}

test('a learner hands in a school task from their page', async ({ page }) => {
  const calls = await signIn(page, TASK);
  await page.goto('/me/');
  await page.getByRole('link', { name: 'Hand in this task' }).click();
  await expect(page).toHaveURL(new RegExp(`/school-task/#a=${ALLOC}$`));
  await expect(page.getByRole('heading', { name: 'Crank rhino build' })).toBeVisible();
  await expect(page.getByText(/Sizwe Primary · Due /)).toBeVisible();
  // Camera only; no program asked for, so no editor.
  await expect(page.getByText('Take a photo')).toBeVisible();
  await expect(page.getByText('Choose a photo')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Your program' })).toHaveCount(0);
  await page.getByLabel('What did you make?').fill('A rhino that nods.');
  await page.getByRole('button', { name: 'Hand in' }).click();
  await expect(page.getByText('Handed in.')).toBeVisible();
  const sent = calls.find((c) => c.url.endsWith('/hand_in_task'));
  expect(sent?.body).toMatchObject({
    p_allocation: ALLOC,
    p_files: 0,
    p_items: [{ type: 'notes', prompt: 'made', body: 'A rhino that nods.' }]
  });
  expect(sent?.body).not.toHaveProperty('p_lesson');
  expect(calls.some((c) => c.url.endsWith('/rpc/hand_in'))).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('after the due date a handed-in task can’t be handed in again', async ({ page }) => {
  await signIn(page, {
    ...TASK,
    due_at: '2026-01-08T21:59:00Z',
    handed_in_version: 1,
    handed_in_at: '2026-01-05T10:00:00Z',
    late: false,
    locked: false,
    reopened: false
  });
  await page.goto('/me/');
  await page.goto(`/school-task/#a=${ALLOC}`);
  await expect(page.getByText('Handed in on time')).toBeVisible();
  await expect(page.getByText(/The due date has passed. Ask your teacher/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hand in' })).toHaveCount(0);
});
