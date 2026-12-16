// AI first moderation of marking (assessment §6.3, ASM-8b2): in the markbook the class teacher
// asks for it, sees each learner's mark beside the rule flags, the AI's view and the suggested
// sample, and writes a response for the DH. /db/ is faked.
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

type Calls = { fn: string; body: Record<string, unknown> }[];
interface Opts {
  role: 'teacher' | 'dh';
  mode: 'live' | 'advisory' | 'off';
  asked: boolean;
}

async function fake(page: Page, calls: Calls, opts: Opts) {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    const asked = opts.asked || calls.some((c) => c.fn === 'request_ai_marking_review');
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return route.fulfill(
          json([
            {
              role: opts.role,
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
      case '/db/rest/v1/rpc/marking_ai_state':
        return route.fulfill(
          json([
            {
              open: true,
              can_ask: opts.role === 'teacher',
              requested_at: asked ? '2027-02-11T08:00:00Z' : null,
              smt: opts.role === 'dh',
              mode: opts.mode
            }
          ])
        );
      case '/db/rest/v1/rpc/marking_ai_report':
        return route.fulfill(
          json([
            {
              learner_id: 'l2',
              status: 'marked',
              percent: 60,
              flags: ['same_photo', 'mark_far'],
              for_ai: true,
              view: 'lower',
              ai_percent: 35,
              confidence: 0.8,
              note: 'The head does not nod in the photos.',
              reviewed_at: '2027-02-11T08:05:00Z',
              in_sample: true,
              requested_at: '2027-02-11T08:00:00Z',
              response: null,
              responded_at: null,
              agreed: null
            },
            {
              learner_id: 'l1',
              status: 'marked',
              percent: 80,
              flags: [],
              for_ai: false,
              view: null,
              ai_percent: null,
              confidence: null,
              note: null,
              reviewed_at: null,
              in_sample: false,
              requested_at: '2027-02-11T08:00:00Z',
              response: null,
              responded_at: null
            }
          ])
        );
      case '/db/rest/v1/rpc/request_ai_marking_review':
        calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
        return route.fulfill(json(2));
      case '/db/rest/v1/rpc/agree_ai_mark':
      case '/db/rest/v1/rpc/respond_ai_marking':
        calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
        return route.fulfill(json(null));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
}

test('the teacher asks for AI moderation of their marking and responds for the DH', async ({
  page
}) => {
  const calls: Calls = [];
  await fake(page, calls, { role: 'teacher', mode: 'live', asked: false });
  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  await page.locator('summary', { hasText: 'Formal tasks for this class' }).click();
  await page.locator('summary', { hasText: 'Markbook' }).click();
  const ai = page.getByTestId('marking-ai');
  await expect(ai.getByText(/ask the AI to look at your marking/)).toBeVisible();
  await ai.getByRole('button', { name: 'Ask for AI moderation' }).click();
  await expect(ai.getByText('Asked for 2 learners.', { exact: false })).toBeVisible();
  expect(calls[0]?.body).toEqual({ p_allocation: 'a1' });

  await expect(ai.getByText(/Written by AI\. AI can be wrong\./)).toBeVisible();
  await expect(ai.getByText('1 learners in the suggested sample for the DH.')).toBeVisible();
  await expect(ai.getByText('Same photo as another learner')).toBeVisible();
  await expect(ai.getByText('The AI would give less (35%).')).toBeVisible();
  await expect(ai.getByText(/Rule checks only/)).toBeVisible();
  await ai
    .getByLabel('Your response for the DH')
    .fill('They built it together; the nod shows in the video we watched in class.');
  await ai.getByRole('button', { name: 'Save response' }).click();
  await expect(ai.getByText('Response saved.')).toBeVisible();
  expect(calls[1]).toMatchObject({
    fn: 'respond_ai_marking',
    body: { p_allocation: 'a1', p_learner: 'l2', p_response: expect.stringMatching(/together/) }
  });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the DH says whether they agree, and sees when the AI is advice only', async ({ page }) => {
  const calls: Calls = [];
  await fake(page, calls, { role: 'dh', mode: 'advisory', asked: true });
  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  await page.locator('summary', { hasText: 'Formal tasks for this class' }).click();
  await page.locator('summary', { hasText: 'Markbook' }).click();
  const ai = page.getByTestId('marking-ai');
  await expect(ai.getByText(/advice only for now/)).toBeVisible();
  await expect(ai.getByRole('button', { name: 'Ask for AI moderation' })).toHaveCount(0);
  await ai.getByRole('button', { name: "I don't agree" }).click();
  await expect(ai.getByText(/Your answers help decide/)).toBeVisible();
  expect(calls[0]).toMatchObject({
    fn: 'agree_ai_mark',
    body: { p_allocation: 'a1', p_learner: 'l2', p_agree: false }
  });
});
