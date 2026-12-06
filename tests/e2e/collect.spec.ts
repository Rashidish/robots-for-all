// Collect mode (submissions SUB-2b, spec §4.2): a teacher hands in a team's build from one phone
// with no connection; it waits in the teacher's outbox and is sent with the teacher's session
// when the phone is back online. Each team member is credited. /db/ and /files/ are faked.
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'teacher-token',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: '33333333-3333-4333-8333-333333333333'
});
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});
const ROSTER = [
  { learner_id: 'l1', nickname: 'Lindi K', avatar: 'star', learner_code: 'RFA-0000-0001-Y' },
  { learner_id: 'l2', nickname: 'Sipho M', avatar: 'rocket', learner_code: 'RFA-0000-0002-W' },
  { learner_id: 'l3', nickname: 'Thandi R', avatar: 'moon', learner_code: 'RFA-0000-0003-T' }
];

test('a teacher collects a team’s build offline; it is sent when back online', async ({
  page,
  context
}) => {
  test.setTimeout(90_000);
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const collected: { auth: string; body: Record<string, unknown> }[] = [];
  const uploads: string[] = [];
  await page.route('**/db/**', (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/classes':
        return route.fulfill(json([{ id: 'c1', name: 'Grade 6A' }]));
      case '/db/rest/v1/rpc/class_learner_ids':
        return route.fulfill(json(ROSTER));
      case '/db/rest/v1/rpc/face_blur_on':
        return route.fulfill(json(true));
      case '/db/rest/v1/rpc/collect_hand_in':
        collected.push({
          auth: route.request().headers()['authorization'] ?? '',
          body: route.request().postDataJSON() as Record<string, unknown>
        });
        return route.fulfill(json(1));
      default:
        return route.fulfill(json(null));
    }
  });
  await page.route('**/files/upload', (route) => {
    uploads.push(route.request().headers()['x-rfa-upload'] ?? '');
    return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
  });

  await page.goto('/collect/?class=c1');
  await expect(page.getByLabel('Class')).toHaveValue('c1');
  await page.getByLabel('Lesson').selectOption('p1-gear-01');
  // Pick one from the list and add the other by typing their Learner ID (any case, no dashes).
  await page.getByRole('checkbox', { name: 'Lindi K' }).check();
  await page.getByLabel('Or type a Learner ID').fill('rfa 0000 0003 t');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('checkbox', { name: 'Thandi R' })).toBeChecked();
  await expect(page.getByText('Team: Lindi K, Thandi R')).toBeVisible();
  // A wrong ID says so.
  await page.getByLabel('Or type a Learner ID').fill('RFA-0000-0009-X');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('alert')).toContainText("isn't in this class");

  // A photo of the build, checked for faces on the phone (the model is fetched while online).
  const jpeg = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 800;
    c.height = 600;
    const g = c.getContext('2d');
    if (!g) throw new Error('no canvas');
    g.fillStyle = '#a97';
    g.fillRect(0, 0, 800, 600);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
    return [...new Uint8Array(await (blob as Blob).arrayBuffer())];
  });
  await page
    .locator('label', { hasText: 'Photo: The whole robot' })
    .locator('input[type=file]')
    .setInputFiles({ name: 'build.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg) });
  await expect(page.getByText('No faces found')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('checkbox', { name: 'Built and working' }).check();

  // No connection: saved on the phone.
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Save and next learner' }).click();
  await expect(page.getByText('Saved for Lindi K, Thandi R.')).toBeVisible();
  await expect(page.getByText('Waiting to send: 1')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Lindi K' })).not.toBeChecked();
  expect(collected).toEqual([]);

  // Back online: sent with the teacher's session; each member credited.
  await context.setOffline(false);
  await expect.poll(() => uploads.length, { timeout: 15_000 }).toBe(1);
  expect(collected).toHaveLength(1);
  expect(collected[0]?.auth).toBe('Bearer teacher-token');
  expect(collected[0]?.body).toMatchObject({
    p_lesson: 'p1-gear-01',
    p_class: 'c1',
    p_learners: ['l1', 'l3'],
    p_built_working: true,
    p_files: 1
  });
  expect(JSON.parse(uploads[0] ?? '{}')).toMatchObject({
    type: 'photo',
    position: 9,
    meta: { source: 'collect', face_check: 'passed', shot: 'whole' }
  });
  await expect(page.getByText('Sent: 1')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('a teacher collects a school task for the learners it is for (SUB-3b3)', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const collected: Record<string, unknown>[] = [];
  await page.route('**/db/**', (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/classes':
        return route.fulfill(json([{ id: 'c1', name: 'Grade 6A' }]));
      case '/db/rest/v1/rpc/class_learner_ids':
        return route.fulfill(json(ROSTER));
      case '/db/rest/v1/rpc/face_blur_on':
        return route.fulfill(json(true));
      case '/db/rest/v1/rpc/class_formal_tasks':
        return route.fulfill(
          json([
            {
              task_id: 't1',
              title: 'Crank rhino build',
              evidence: { code: 'off', photos: null, notes: 'off', answer_sheet: 'off' },
              allocation_id: 'a1',
              mode: 'individual',
              learners: ['l1', 'l2'],
              groups: null,
              due_at: '2099-02-08T21:59:00Z',
              is_open: true,
              lesson_id: null
            },
            { task_id: 't2', title: 'Not given yet', allocation_id: null, is_open: false }
          ])
        );
      case '/db/rest/v1/rpc/collect_task':
        collected.push(route.request().postDataJSON() as Record<string, unknown>);
        return route.fulfill(json([{ version: 1, late: false }]));
      default:
        return route.fulfill(json(null));
    }
  });
  await page.goto('/collect/?class=c1');
  await expect(page.getByLabel('Class')).toHaveValue('c1');
  await expect(page.locator('option', { hasText: 'Not given yet' })).toHaveCount(0);
  await page.getByLabel('Lesson').selectOption({ label: 'Crank rhino build' });
  await expect(page.getByText(/Only the learners this task is for/)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Thandi R' })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Lindi K' }).check();
  // The task asks for no photos: only "built and working".
  await expect(page.getByText(/^Photo:/)).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Built and working' }).check();
  await page.getByRole('button', { name: 'Save and next learner' }).click();
  await expect.poll(() => collected.length).toBe(1);
  expect(collected[0]).toMatchObject({
    p_allocation: 'a1',
    p_learners: ['l1'],
    p_built_working: true,
    p_files: 0
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});
