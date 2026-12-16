import { expect, test } from '@playwright/test';

// AI first moderation of tasks (assessment §6.2, ASM-8a): the DH sees the AI's findings beside a
// task waiting for them, says whether they agree with each, and still decides.
const SLOTS = [
  { id: 't1-test', term: 1, type: 'test', share: 7.5, title: 'Algorithms test', week: 6 },
  { id: 't1-practical', term: 1, type: 'practical', share: 7.5, title: 'Crank rhino', week: 8 }
];
const programme = {
  id: 'p1',
  grade: 5,
  slots: SLOTS,
  approved_slots: SLOTS,
  status: 'approved',
  change_pending: false,
  return_note: null,
  submitted_at: '2026-12-01T08:00:00Z',
  approved_by_code: 'RFS-DDDD-EEEE-F',
  approved_at: '2026-12-02T08:00:00Z',
  published_at: null,
  i_saved: true
};

function world(
  role: string,
  tasks: Record<string, unknown>[],
  findings: Record<string, unknown>[] = []
) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const prints: Record<string, unknown>[] = [];
  const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
  const route = async (r: import('@playwright/test').Route) => {
    const url = new URL(r.request().url());
    const reply = (body: unknown) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    switch (url.pathname) {
      case '/db/rest/v1/adults':
        return reply([{ display_name: 'Ms Mokoena' }]);
      case '/db/rest/v1/organisation_staff':
        return reply([{ role, organisations: org }]);
      case '/db/rest/v1/rpc/formal_status':
        return reply([{ active: true, current_version: '0.3' }]);
      case '/db/rest/v1/rpc/school_programmes':
        return reply([{ ...programme, i_saved: role === 'teacher' }]);
      case '/db/rest/v1/rpc/programme_tasks':
        return reply(tasks);
      case '/db/rest/v1/rpc/task_ai_findings_for':
        return reply(findings);
      case '/db/rest/v1/rpc/school_rubrics':
        return reply([]);
      case '/db/rest/v1/rpc/count_school_prints':
        prints.push(r.request().postDataJSON() as Record<string, unknown>);
        return reply(1);
      case '/db/rest/v1/rpc/save_school_rubric':
      case '/db/rest/v1/rpc/save_task':
      case '/db/rest/v1/rpc/submit_task':
      case '/db/rest/v1/rpc/moderate_task':
      case '/db/rest/v1/rpc/agree_ai_finding':
        calls.push({ fn, body: r.request().postDataJSON() as Record<string, unknown> });
        return reply('t1');
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  };
  return { calls, prints, route };
}

const session = () =>
  localStorage.setItem(
    'rfa-session',
    JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
  );

const TASK = {
  id: 't1',
  slot_id: 't1-practical',
  version: 1,
  status: 'submitted',
  title: 'Crank rhino build',
  caps_codes: ['R.5', 'C.2'],
  topic: 'Mechanisms',
  marks: 20,
  duration_minutes: 90,
  brief: 'Build a rhino whose head nods when you turn the crank.',
  memo: '2 marks for a working crank.',
  rubric_id: null,
  lesson_id: null,
  evidence: { code: 'off', photos: null, notes: 'off', answer_sheet: 'off' },
  resources: null,
  language: 'en',
  return_note: null,
  saved_by_code: 'RFS-AAAA-BBBB-C',
  submitted_at: '2026-12-05T08:00:00Z',
  approved_by_code: null,
  approved_at: null,
  approved_versions: 0,
  i_saved: false
};
const FINDINGS = [
  {
    version: 1,
    area: 'marks',
    level: 'blocking',
    finding: 'The memo gives 2 marks, but the task is out of 20.',
    fix: 'Add the marks for the other steps.',
    agreed: null,
    reviewed_at: '2026-12-05T08:05:00Z'
  },
  {
    version: 1,
    area: 'caps',
    level: 'ok',
    finding: 'R.5 and C.2 fit a Grade 5 practical.',
    fix: null,
    agreed: true,
    reviewed_at: '2026-12-05T08:05:00Z'
  }
];

test.describe('AI first moderation of tasks', () => {
  test('the DH sees the findings, agrees with one and still approves', async ({ page }) => {
    const w = world('dh', [TASK], FINDINGS);
    await page.addInitScript(session);
    await page.route('**/db/**', w.route);
    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Programme of assessment' }).click();
    const box = page.getByTestId('task-ai-findings');
    await expect(box).toBeVisible();
    await expect(box.getByText('Written by AI. AI can be wrong.')).toBeVisible();
    await expect(box.getByText('Blocking')).toBeVisible();
    await expect(box.getByText('Suggested fix: Add the marks for the other steps.')).toBeVisible();
    await expect(box.getByText('You agreed.')).toBeVisible();
    await box.getByRole('button', { name: 'I agree' }).first().click();
    await expect.poll(() => w.calls.length).toBe(1);
    expect(w.calls[0]).toEqual({
      fn: 'agree_ai_finding',
      body: { p_task: 't1', p_area: 'marks', p_agree: true }
    });
    await page.getByRole('button', { name: 'Approve and lock' }).click();
    await expect.poll(() => w.calls.length).toBe(2);
    expect(w.calls[1]?.fn).toBe('moderate_task');
  });

  test('shows nothing while there are no findings (switch off or not opted in)', async ({
    page
  }) => {
    const w = world('dh', [TASK]);
    await page.addInitScript(session);
    await page.route('**/db/**', w.route);
    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Programme of assessment' }).click();
    await expect(page.getByText('2 marks for a working crank.')).toBeVisible();
    await expect(page.getByTestId('task-ai-findings')).toHaveCount(0);
  });
});
