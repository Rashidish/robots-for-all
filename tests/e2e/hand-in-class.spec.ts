// What a class handed in (submissions SUB-1d, FR-S14): the teacher sees each hand-in, opens the
// program in the code editor and gives feedback; the learner sees it on the hand-in screen.
// /db/ and /files/ are faked.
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
const PROGRAM = { format: 'robot-for-all-program', version: 1, name: 'Blink', blocks: {} };

test('a teacher sees the work handed in, opens it and gives feedback', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: unknown[] = [];
  let status = 'handed_in';
  let feedback: { kind: string; comment: string | null; given_at: string }[] = [];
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
              name: 'Grade 6A',
              grade_band: '5-6',
              language: 'en',
              class_code: 'BCDFGH',
              enrol_token: 'f'.repeat(32)
            }
          ])
        );
      case '/db/rest/v1/class_learners':
        return route.fulfill(
          json(
            url.searchParams.get('class_id')
              ? [{ learner_id: 'l1', learners: { nickname: 'Thandi R' } }]
              : [{ class_id: 'c1' }]
          )
        );
      case '/db/rest/v1/submissions':
        calls.push({ query: url.searchParams.get('learner_ids') });
        return route.fulfill(
          json([
            {
              id: 's1',
              context_ref: 'p2-display-01',
              learner_ids: ['l1'],
              version: 1,
              handed_in_at: '2026-12-05T09:00:00Z',
              late: false,
              built_working: true,
              status,
              submission_items: [
                { type: 'notes', prompt: 'made', body: 'A heart that blinks forever' },
                { type: 'answer_sheet', sheet_code: 'p2-display-01-81feed' },
                { type: 'code', runs: true, object_key: 'sub/s1/8' },
                {
                  type: 'photo',
                  object_key: 'sub/s1/9',
                  description: 'The whole robot',
                  face_check: 'blurred'
                },
                // The lab's last serial log (electronics lab EL-i3c), the file at 18.
                { type: 'file', position: 18, object_key: 'sub/s1/18' }
              ],
              submission_feedback: feedback
            }
          ])
        );
      case '/db/rest/v1/rpc/give_feedback': {
        const body = route.request().postDataJSON() as {
          p_kind: string;
          p_comment: string | null;
          p_changes: boolean;
        };
        calls.push(body);
        status = body.p_changes ? 'changes_requested' : 'feedback';
        feedback = [{ kind: body.p_kind, comment: body.p_comment, given_at: '2026-12-05' }];
        return route.fulfill(json('f1'));
      }
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  await page.route('**/files/links', (route) => {
    calls.push({ links: route.request().postDataJSON() });
    const { keys } = route.request().postDataJSON() as { keys: string[] };
    return route.fulfill(
      json({
        links: Object.fromEntries(keys.map((k) => [k, `/files/get/${k}?e=1&s=x`])),
        expires: 1
      })
    );
  });
  // A 1 × 1 PNG for the photo (SUB-1c2 thumbnails).
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  );
  await page.route('**/files/get/**', (route) =>
    route.request().url().includes('sub/s1/9')
      ? route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
      : route.request().url().includes('sub/s1/18')
        ? route.fulfill(json({ format: 'robot-for-all-serial', version: 1, csv: 'Seconds,Line\n' }))
        : route.fulfill(json({ format: 'robot-for-all-hand-in', program: PROGRAM }))
  );

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 6A' }).click();
  await page.locator('summary', { hasText: 'Work handed in' }).click();
  await expect(page.getByText('Thandi R')).toBeVisible();
  await expect(page.getByText(/version 1 · .* · on time/)).toBeVisible();
  await expect(page.getByText('A heart that blinks forever')).toBeVisible();
  await expect(page.getByText('Answer sheet: p2-display-01-81feed')).toBeVisible();
  await expect(page.getByText(/runs ✔/)).toBeVisible();
  await expect(page.getByText('Built and working ✔')).toBeVisible();
  // The photo shows as a thumbnail, described by its shot.
  const thumb = page.getByRole('img', { name: 'The whole robot' });
  await expect(thumb).toBeVisible();
  await expect.poll(() => thumb.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(1);

  const opened = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open the program' }).click();
  const editor = await opened;
  expect(editor.url()).toMatch(/\/code\/#open=[A-Za-z0-9_-]+$/);
  await editor.close();

  await expect(page.getByText(/The serial log from the electronics lab/)).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as CSV' }).click();
  const csv = await download;
  expect(csv.suggestedFilename()).toBe('serial-log.csv');

  await page.getByLabel('A short comment (optional)').fill('Make it blink faster');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Try again: Make it blink faster')).toBeVisible();
  // The photo links come with the list (again after each reload); the program's when opened.
  expect(calls.filter((c) => JSON.stringify(c) !== '{"links":{"keys":["sub/s1/9"]}}')).toEqual([
    { query: 'ov.{l1}' },
    { links: { keys: ['sub/s1/8'] } },
    { links: { keys: ['sub/s1/18'] } },
    { p_submission: 's1', p_kind: 'try_again', p_comment: 'Make it blink faster', p_changes: true },
    { query: 'ov.{l1}' }
  ]);
  expect(calls).toContainEqual({ links: { keys: ['sub/s1/9'] } });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('the learner sees the teacher’s feedback on the hand-in screen', async ({ page }) => {
  const LEARNER = '11111111-1111-4111-8111-111111111111';
  await page.route('**/db/rest/v1/rpc/**', (route) =>
    route.fulfill(
      json(
        route.request().url().endsWith('/my_hand_ins')
          ? [
              {
                id: 's1',
                version: 1,
                handed_in_at: '2026-12-05T09:00:00Z',
                late: false,
                status: 'changes_requested',
                feedback: 'try_again',
                comment: 'Make it blink faster'
              }
            ]
          : [{ used_bytes: 0, limit_bytes: 52428800, warn: false, full_now: false }]
      )
    )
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
          nickname: 'Thandi R',
          avatar: 'rocket',
          token: 't',
          expiresAt: Math.floor(Date.now() / 1000) + 86400
        });
        tx.oncomplete = () => resolve();
      };
    });
    sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
  }, LEARNER);
  await page.goto('/lessons/p2-display-01/hand-in/');
  await expect(page.getByRole('heading', { name: 'Handed in before' })).toBeVisible();
  await expect(page.getByText(/Version 1 · .* · your teacher asks you to try again/)).toBeVisible();
  await expect(page.getByText(/Your teacher: Try again: Make it blink faster/)).toBeVisible();
});
