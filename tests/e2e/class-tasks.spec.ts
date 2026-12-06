// Formal tasks in a class (assessment ASM-4b2, FR-T4–T6): the teacher gives an approved task to
// the class in pairs with an opening and a due day, and sets photos instead of notes for one
// learner; the learner sees the open task's brief and evidence checklist, never the memo.
// /db/ is faked.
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
const EVIDENCE = {
  code: 'required',
  photos: { min: 1, max: 3 },
  notes: 'required',
  answer_sheet: 'off'
};
const KIDS = ['l1', 'l2', 'l3', 'l4'].map((id, i) => ({
  learner_id: id,
  nickname: ['Thandi R', 'Sipho M', 'Lindi K', 'Ayanda N'][i],
  avatar: 'rocket',
  learner_code: `RFA-AB12-CD3${i}-E`
}));
const TASK = {
  task_id: 't1',
  year: 2027,
  grade: 5,
  slot_id: 't1-practical',
  title: 'Crank rhino build',
  version: 1,
  marks: 20,
  duration_minutes: 90,
  evidence: EVIDENCE,
  brief_published_at: '2026-12-05T08:00:00Z',
  allocation_id: null,
  mode: null,
  learners: null,
  groups: null,
  opens_at: null,
  due_at: null,
  is_open: false,
  options: []
};

test('a teacher gives a formal task to the class in pairs', async ({ page }) => {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let task: Record<string, unknown> = TASK;
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return route.fulfill(
          json([
            {
              role: 'teacher',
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
        return route.fulfill(json([task]));
      case '/db/rest/v1/rpc/allocate_task': {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        calls.push({ fn, body });
        task = {
          ...TASK,
          allocation_id: 'a1',
          mode: body['p_mode'],
          groups: body['p_groups'],
          opens_at: body['p_opens'],
          due_at: body['p_due'],
          is_open: true
        };
        return route.fulfill(json('a1'));
      }
      case '/db/rest/v1/rpc/set_learner_option':
        calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
        return route.fulfill(json(null));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  await page.locator('summary', { hasText: 'Formal tasks for this class' }).click();
  await expect(page.getByText('Crank rhino build')).toBeVisible();
  await expect(page.getByText('Not given to this class.')).toBeVisible();
  await page.getByRole('button', { name: 'Give to this class' }).click();
  await page.getByLabel('In pairs').check();
  await expect(page.getByLabel('Thandi R')).toHaveValue('1');
  await expect(page.getByLabel('Ayanda N')).toHaveValue('2');
  await page.getByLabel('Opens on').fill('2027-02-01');
  await page.getByLabel('Due on').fill('2027-01-20');
  await expect(page.getByText('Choose an opening day and a due day')).toBeVisible();
  await page.getByLabel('Due on').fill('2027-02-08');
  await page.getByRole('button', { name: 'Save for this class' }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]?.body).toMatchObject({
    p_task: 't1',
    p_class: 'c1',
    p_mode: 'pairs',
    p_learners: null,
    p_groups: [
      ['l1', 'l2'],
      ['l3', 'l4']
    ]
  });
  await expect(page.getByText(/Open since 2027-02-01, due 2027-02-08/)).toBeVisible();
  await expect(page.getByText('In pairs (2)')).toBeVisible();

  await page.locator('summary', { hasText: 'Alternate assessment and other evidence' }).click();
  await page.getByLabel('Photos instead of written notes').first().check();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]?.body).toEqual({
    p_allocation: 'a1',
    p_learner: 'l1',
    p_attainment: 'grade',
    p_evidence: { ...EVIDENCE, notes: 'off' }
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('the learner sees the open task’s brief and what to hand in', async ({ page }) => {
  const LEARNER = '11111111-1111-4111-8111-111111111111';
  let auth: string | null = null;
  await page.route('**/db/rest/v1/rpc/my_formal_tasks', (route) => {
    auth = route.request().headers()['authorization'] ?? null;
    return route.fulfill(
      json([
        {
          allocation_id: 'a1',
          school: 'Sizwe Primary',
          title: 'Crank rhino build',
          topic: 'Mechanisms',
          marks: 20,
          duration_minutes: 90,
          brief: 'Build a rhino whose head nods when you turn the crank.',
          rubric_id: null,
          evidence: { ...EVIDENCE, notes: 'off' },
          language: 'en',
          opens_at: '2027-02-01T00:00:00Z',
          due_at: '2027-02-08T21:59:00Z',
          mode: 'pairs',
          partners: ['Sipho M'],
          handed_in_version: 1,
          handed_in_at: '2027-02-05T10:00:00Z',
          late: false,
          locked: true,
          reopened: false
        }
      ])
    );
  });
  await page.route('**/db/rest/v1/**', (route) => route.fallback());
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
  await page.goto('/me/');
  await expect(page.getByRole('heading', { name: 'School tasks' })).toBeVisible();
  await expect(page.getByText('Build a rhino whose head nods')).toBeVisible();
  await expect(page.getByText('You work with: Sipho M')).toBeVisible();
  await expect(page.getByText(/Handed in, on time · .* · checked by your teacher/)).toBeVisible();
  await expect(page.getByText('Your program · needed')).toBeVisible();
  await expect(page.getByText('Photos (1–3) · needed')).toBeVisible();
  await expect(page.getByText('Written notes')).toHaveCount(0);
  expect(auth).toBe('Bearer learner.token.sig');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('the teacher authenticates a hand-in and gives a second opportunity', async ({ page }) => {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return route.fulfill(
          json([
            {
              role: 'teacher',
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
              ...TASK,
              allocation_id: 'a1',
              mode: 'individual',
              opens_at: '2027-02-01T00:00:00Z',
              due_at: '2027-02-08T21:59:00Z',
              is_open: true
            }
          ])
        );
      case '/db/rest/v1/rpc/task_hand_ins':
        return route.fulfill(
          json([
            {
              learner_id: 'l1',
              nickname: 'Thandi R',
              submission_id: 'a'.repeat(64),
              version: 1,
              handed_in_at: '2027-02-05T10:00:00Z',
              late: false,
              files_in: 2,
              files_expected: 2,
              locked_at: null,
              due_at: '2027-02-08T21:59:00Z',
              reopened: false
            },
            {
              learner_id: 'l2',
              nickname: 'Sipho M',
              submission_id: null,
              version: null,
              handed_in_at: null,
              late: null,
              files_in: 0,
              files_expected: null,
              locked_at: null,
              due_at: '2027-02-08T21:59:00Z',
              reopened: false
            }
          ])
        );
      case '/db/rest/v1/rpc/lock_hand_in':
      case '/db/rest/v1/rpc/reopen_task':
        calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
        return route.fulfill(json(null));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  await page.locator('summary', { hasText: 'Formal tasks for this class' }).click();
  await page.locator('summary', { hasText: 'Hand-ins' }).click();
  await expect(page.getByText('Hand-ins (1 of 2)')).toBeVisible();
  await expect(page.getByText(/Thandi R · On time, 2027-02-05/)).toBeVisible();
  await expect(page.getByText('Sipho M · Not handed in yet')).toBeVisible();
  await page.getByRole('button', { name: 'Authenticate' }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]).toEqual({ fn: 'lock_hand_in', body: { p_submission: 'a'.repeat(64) } });

  await page.getByRole('button', { name: 'Second opportunity' }).nth(1).click();
  await page.getByLabel('Reason').selectOption({ label: 'Illness' });
  await page.getByLabel('New due date').fill('2027-02-15');
  await page.getByRole('button', { name: 'Reopen for this learner' }).click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]?.body).toMatchObject({
    p_allocation: 'a1',
    p_learner: 'l2',
    p_reason: 'illness'
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});
