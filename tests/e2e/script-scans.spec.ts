// Scanned paper scripts (assessment FR-M6, ASM-9b): in the markbook the class teacher photographs
// a learner's paper script, covers the name with the black band, and the page is sent to the
// files service; the DH sees the pages but can't add or delete them. /db/ and /files/ are faked.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});
const KIDS = ['l1', 'l2'].map((id, i) => ({
  learner_id: id,
  nickname: ['Thandi R', 'Sipho M'][i],
  avatar: 'rocket',
  learner_code: `RFA-AB12-CD3${i}-E`
}));
const mark = (learner_id: string, nickname: string, percent: number) => ({
  learner_id,
  nickname,
  status: 'marked',
  scores: { kind: 'marks', marks: [Math.round(percent / 5)] },
  percent,
  reason: null,
  feedback: null,
  submission_id: null,
  version: 1,
  staff_code: 'RFS-XY12-ZW34-K',
  marked_at: '2027-02-10T08:00:00Z',
  released_at: null,
  hand_in_id: null,
  hand_in_locked: null
});

// A 1×1 PNG: enough for the page to be drawn, made grey and sent.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

type Calls = { fn: string; body: unknown; headers?: Record<string, string> }[];

async function fake(page: Page, calls: Calls, role: 'teacher' | 'dh') {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/files/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/files/scan') {
      calls.push({ fn: 'scan', body: null, headers: route.request().headers() });
      return route.fulfill(json({ key: 'scan/a1/k1' }));
    }
    if (url.pathname === '/files/links') {
      calls.push({ fn: 'links', body: route.request().postDataJSON() });
      return route.fulfill(json({ links: { 'scan/a1/k0': '/files/get/scan-a1-k0' } }));
    }
    return route.fulfill(json({}));
  });
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return route.fulfill(
          json([
            {
              role,
              organisations: { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: 'x' }
            }
          ])
        );
      case '/db/rest/v1/classes':
        return route.fulfill(
          json([
            {
              id: 'c1',
              organisation_id: 'o1',
              name: 'Grade 5A',
              grade_band: '5-6',
              language: 'en',
              class_code: 'BCDFGH',
              enrol_token: 'f'.repeat(32)
            }
          ])
        );
      case '/db/rest/v1/class_learners':
        return route.fulfill(json([{ class_id: 'c1' }]));
      case '/db/rest/v1/rpc/class_learner_ids':
        return route.fulfill(json(KIDS));
      case '/db/rest/v1/rpc/class_formal_tasks':
        return route.fulfill(
          json([
            {
              task_id: 't1',
              year: 2027,
              grade: 5,
              slot_id: 't1-practical',
              title: 'Crank rhino build',
              version: 1,
              marks: 20,
              duration_minutes: 90,
              evidence: { code: 'off', photos: { min: 1, max: 3 }, notes: 'off' },
              brief_published_at: '2026-12-05T08:00:00Z',
              allocation_id: 'a1',
              mode: 'individual',
              learners: null,
              groups: null,
              opens_at: null,
              due_at: null,
              is_open: true,
              options: []
            }
          ])
        );
      case '/db/rest/v1/rpc/task_marking':
        return route.fulfill(
          json([
            {
              title: 'Crank rhino build',
              marks: 20,
              rubric_id: null,
              school_rubric_kind: null,
              school_criteria: null,
              slot_id: 't1-practical',
              version: 1
            }
          ])
        );
      case '/db/rest/v1/rpc/task_marks_for':
        return route.fulfill(json([mark('l1', 'Thandi R', 80), mark('l2', 'Sipho M', 60)]));
      case '/db/rest/v1/rpc/scans_open':
        return route.fulfill(json(role === 'teacher'));
      case '/db/rest/v1/rpc/script_scans_for':
        return route.fulfill(
          json([
            {
              learner_id: 'l1',
              page: 1,
              object_key: 'scan/a1/k0',
              uploaded_at: '2027-02-10T08:00:00Z'
            },
            ...(calls.some((c) => c.fn === 'scan')
              ? [
                  {
                    learner_id: 'l2',
                    page: 1,
                    object_key: 'scan/a1/k1',
                    uploaded_at: '2027-02-11T08:00:00Z'
                  }
                ]
              : [])
          ])
        );
      case '/db/rest/v1/rpc/delete_script_scan':
        calls.push({ fn, body: route.request().postDataJSON() });
        return route.fulfill(json(null));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
}

async function openMarkbook(page: Page) {
  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  await page.locator('summary', { hasText: 'Formal tasks for this class' }).click();
  await page.locator('summary', { hasText: 'Markbook' }).click();
  return page.getByTestId('script-scans');
}

test('the teacher scans a page with the name covered and it is sent', async ({ page }) => {
  const calls: Calls = [];
  await fake(page, calls, 'teacher');
  const scans = await openMarkbook(page);
  await expect(scans.getByText('Thandi R')).toBeVisible();
  await expect(scans.getByText('1 pages')).toBeVisible();
  await scans.getByRole('button', { name: 'Scan a page' }).nth(1).click();
  await scans
    .getByLabel('Take or choose a photo')
    .setInputFiles({ name: 'page.png', mimeType: 'image/png', buffer: PNG });
  await expect(scans.getByRole('img', { name: 'What will be saved' })).toBeVisible();
  await scans.getByLabel(/Band height/).fill('20');
  await scans.getByRole('button', { name: 'Save page' }).click();
  await expect(scans.getByText('1 pages sent.')).toBeVisible();
  const sent = calls.find((c) => c.fn === 'scan');
  // WebP where the browser can make it, JPEG otherwise (as photos do).
  expect(sent?.headers?.['content-type']).toMatch(/^image\/(webp|jpeg)$/);
  expect(JSON.parse(sent?.headers?.['x-rfa-scan'] ?? '{}')).toEqual({
    allocation: 'a1',
    learner: 'l2',
    page: 1,
    covered: true
  });

  await scans.getByRole('button', { name: 'Show pages' }).first().click();
  await expect(scans.getByRole('link', { name: 'Open' })).toHaveAttribute(
    'href',
    '/files/get/scan-a1-k0'
  );
  await scans.getByRole('button', { name: 'Delete page 1' }).first().click();
  await expect
    .poll(() => calls.find((c) => c.fn === 'delete_script_scan')?.body)
    .toEqual({ p_allocation: 'a1', p_learner: 'l1', p_page: 1 });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the DH sees the pages but cannot scan or delete', async ({ page }) => {
  const calls: Calls = [];
  await fake(page, calls, 'dh');
  const scans = await openMarkbook(page);
  await expect(scans.getByText('1 pages')).toBeVisible();
  await expect(scans.getByRole('button', { name: 'Scan a page' })).toHaveCount(0);
  await expect(scans.getByRole('button', { name: /Delete page/ })).toHaveCount(0);
  await expect(scans.getByRole('button', { name: 'Show pages' })).toBeVisible();
});
