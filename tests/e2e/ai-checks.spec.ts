// AI checks of hand-ins, what people see (submissions SUB-4a2): the parent's own consent, shown
// only while the ai_checks switch is on; "AI checked" with fixed tips for the learner and the
// teacher. /db/ is faked.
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
const CHILD = {
  id: 'l1',
  nickname: 'Thandi R',
  grade: 4,
  avatar: 'rocket',
  language: 'en',
  created_at: '2026-11-25T05:00:00Z'
};

test('a parent turns AI checks on and off, only while the switch is on', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: unknown[] = [];
  let on = false;
  let switchOn = false;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/learners':
        return route.fulfill(json([CHILD]));
      case '/db/rest/v1/rpc/legal_switch_on':
        return route.fulfill(
          json(
            (route.request().postDataJSON() as { p_key: string }).p_key === 'ai_checks' && switchOn
          )
        );
      case '/db/rest/v1/rpc/my_children_ai_checks':
        return route.fulfill(json([{ learner_id: 'l1', ai_checks_on: on }]));
      case '/db/rest/v1/rpc/set_ai_checks_consent': {
        const body = route.request().postDataJSON() as { p_on: boolean };
        calls.push(body);
        on = body.p_on;
        return route.fulfill(json(null));
      }
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  await page.goto('/account/');
  await expect(page.getByText('Thandi R').first()).toBeVisible();
  await expect(page.getByTestId('ai-checks-control')).toHaveCount(0);

  switchOn = true;
  await page.reload();
  await page.locator('summary', { hasText: 'AI checks of hand-ins' }).click();
  await expect(page.getByText('AI checks of hand-ins: off')).toBeVisible();
  await expect(
    page.getByText(/never send your child's name, nickname, school or a video/)
  ).toBeVisible();
  await expect(page.getByTestId('ai-checks-control')).toContainText('outside South Africa');
  const turnOn = page.getByRole('button', { name: 'Turn AI checks on' });
  await expect(turnOn).toBeDisabled();
  await page.getByLabel(/I allow an AI to check the work my child hands in/).check();
  await turnOn.click();
  await expect(page.getByRole('status')).toHaveText('AI checks are on for your child.');
  await expect(page.getByText('AI checks of hand-ins: on')).toBeVisible();
  await page.getByRole('button', { name: 'Turn AI checks off' }).click();
  await expect(page.getByText('AI checks of hand-ins: off')).toBeVisible();
  expect(calls).toEqual([
    { p_learner: 'l1', p_on: true, p_notice: '1.0' },
    { p_learner: 'l1', p_on: false, p_notice: null }
  ]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('the learner sees "AI checked" with a tip, and can ask the teacher to look', async ({
  page
}) => {
  const LEARNER = '11111111-1111-4111-8111-111111111111';
  const appeals: unknown[] = [];
  await page.route('**/db/rest/v1/rpc/**', (route) => {
    const url = route.request().url();
    return route.fulfill(
      json(
        url.endsWith('/my_hand_ins')
          ? [
              {
                id: 's1',
                version: 1,
                handed_in_at: '2026-12-05T09:00:00Z',
                late: false,
                status: 'handed_in',
                feedback: null,
                comment: null
              }
            ]
          : url.endsWith('/appeal_ai_check')
            ? (appeals.push(route.request().postDataJSON()), true)
            : url.endsWith('/my_hand_in_checks')
              ? [
                  {
                    id: 's1',
                    version: 1,
                    verdict: 'have_a_look',
                    code_tip: 'code_unfinished',
                    notes_tip: 'none'
                  }
                ]
              : [{ used_bytes: 0, limit_bytes: 52428800, warn: false, full_now: false }]
      )
    );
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
          token: 't',
          expiresAt: Math.floor(Date.now() / 1000) + 86400
        });
        tx.oncomplete = () => resolve();
      };
    });
    sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
  }, LEARNER);
  await page.goto('/lessons/p2-display-01/hand-in/');
  await expect(page.getByTestId('ai-checked')).toHaveText('AI checked: have another look');
  await expect(page.getByText('Your program stops short of what the lesson asks.')).toBeVisible();
  await expect(
    page.getByText('Written by AI. AI can be wrong. Not sure? Ask your teacher.')
  ).toBeVisible();
  await page.getByRole('button', { name: 'Ask my teacher to look' }).click();
  await expect(page.getByText('You asked your teacher to look at this.')).toBeVisible();
  expect(appeals).toEqual([{ p_submission: 's1' }]);
});

test('the teacher sees the AI check beside the hand-in, and when it was unsure', async ({
  page
}) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  let select = '';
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
        select = url.searchParams.get('select') ?? '';
        return route.fulfill(
          json([
            {
              id: 's1',
              context: 'lesson',
              context_ref: 'p2-display-01',
              learner_ids: ['l1'],
              version: 2,
              handed_in_at: '2026-12-05T09:00:00Z',
              late: false,
              built_working: null,
              status: 'handed_in',
              submission_items: [{ type: 'notes', prompt: 'made', body: 'A heart' }],
              submission_feedback: [],
              submission_ai_checks: [
                {
                  version: 1,
                  verdict: 'looks_good',
                  code_tip: 'none',
                  notes_tip: 'none',
                  confidence: 0.9
                },
                {
                  version: 2,
                  verdict: 'have_a_look',
                  code_tip: 'none',
                  notes_tip: 'notes_short',
                  photo_tip: 'photo_unclear',
                  confidence: 0.4,
                  appealed_at: '2026-12-06T08:00:00Z',
                  answered_at: null
                }
              ]
            }
          ])
        );
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 6A' }).click();
  await page.locator('summary', { hasText: 'Work handed in' }).click();
  await expect(page.getByTestId('ai-appeal')).toHaveText('Asked you to look at the AI check');
  const checked = page.getByTestId('ai-checked');
  await expect(checked).toContainText('AI checked: have another look (the AI was not sure)');
  await expect(checked).toContainText('Say a bit more in your notes');
  await expect(checked).toContainText('Take a photo where the build and how it moves can be seen.');
  expect(select).toContain(
    'submission_ai_checks(version,verdict,code_tip,notes_tip,photo_tip,confidence,appealed_at,answered_at)'
  );
});
