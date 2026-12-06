import { expect, test } from '@playwright/test';

// Formal tasks (assessment spec §5.3, ASM-4b1): a teacher writes the task for a slot of an
// approved programme and submits it; the DH approves it.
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

function world(role: string, tasks: Record<string, unknown>[]) {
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
      case '/db/rest/v1/rpc/school_rubrics':
        return reply([]);
      case '/db/rest/v1/rpc/count_school_prints':
        prints.push(r.request().postDataJSON() as Record<string, unknown>);
        return reply(1);
      case '/db/rest/v1/rpc/save_school_rubric':
      case '/db/rest/v1/rpc/save_task':
      case '/db/rest/v1/rpc/submit_task':
      case '/db/rest/v1/rpc/moderate_task':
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

test.describe('formal tasks', () => {
  test('a teacher writes the practical task and sees what is missing', async ({ page }) => {
    const w = world('teacher', []);
    await page.addInitScript(session);
    await page.route('**/db/**', w.route);
    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Programme of assessment' }).click();
    await expect(page.getByRole('heading', { name: 'Formal tasks' })).toBeVisible();
    await page.getByRole('button', { name: 'Write the task' }).nth(1).click();
    const save = page.getByRole('button', { name: 'Save the task' });
    await expect(save).toBeDisabled();
    await expect(page.getByText(/Still to fix:[\s\S]*a topic/)).toBeVisible();
    await page.getByLabel('Topic').fill('Mechanisms');
    await page.getByLabel(/CAPS codes/).fill('r.5, C.2');
    await page.getByLabel(/^Marks/).fill('20');
    await page
      .getByLabel(/^Learner brief/)
      .fill('Build a rhino whose head nods when you turn the crank. Photograph it from the side.');
    await page.getByLabel('Memo (staff only)').fill('2 marks for a working crank.');
    await page.getByLabel('Photos (most)').selectOption('3');
    await page.getByLabel('Photos (at least)').selectOption('1');
    await save.click();
    await expect.poll(() => w.calls.length).toBe(1);
    expect(w.calls[0]?.body).toMatchObject({
      p_programme: 'p1',
      p_slot: 't1-practical',
      p_title: 'Crank rhino',
      p_codes: ['R.5', 'C.2'],
      p_marks: 20,
      p_duration: 60,
      p_language: 'en',
      p_evidence: { code: 'off', photos: { min: 1, max: 3 }, notes: 'off', answer_sheet: 'off' }
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  });

  test('the DH reads the brief and memo and approves', async ({ page }) => {
    const w = world('dh', [
      {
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
      }
    ]);
    await page.addInitScript(session);
    await page.route('**/db/**', w.route);
    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Programme of assessment' }).click();
    await expect(page.getByRole('heading', { name: 'Tasks to moderate' })).toBeVisible();
    await expect(page.getByText('2 marks for a working crank.')).toBeVisible();
    await page.getByRole('button', { name: 'Approve and lock' }).click();
    await expect.poll(() => w.calls.length).toBe(1);
    expect(w.calls[0]).toEqual({
      fn: 'moderate_task',
      body: { p_id: 't1', p_approve: true, p_note: null }
    });
  });

  test('prints the learners’ copy without the memo, and starts a rubric from the library', async ({
    page
  }) => {
    const w = world('teacher', [
      {
        id: 't1',
        slot_id: 't1-practical',
        version: 1,
        status: 'approved',
        title: 'Crank rhino build',
        caps_codes: ['R.5'],
        topic: 'Mechanisms',
        marks: null,
        duration_minutes: 90,
        brief: 'Build a rhino whose head nods when you turn the crank.',
        memo: 'Two marks for a working crank.',
        rubric_id: 'robotics-project',
        school_rubric_id: null,
        lesson_id: null,
        evidence: { code: 'off', photos: { min: 1, max: 3 }, notes: 'off', answer_sheet: 'off' },
        resources: null,
        language: 'en',
        return_note: null,
        saved_by_code: 'RFS-AAAA-BBBB-C',
        submitted_at: '2026-12-05T08:00:00Z',
        approved_by_code: 'RFS-DDDD-EEEE-F',
        approved_at: '2026-12-05T09:00:00Z',
        approved_versions: 1,
        i_saved: true,
        brief_published_at: null
      }
    ]);
    await page.addInitScript(session);
    await page.addInitScript(() => {
      window.print = () => undefined;
    });
    await page.route('**/db/**', w.route);
    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Programme of assessment' }).click();
    await page.getByLabel(/Copies you'll make/).fill('28');
    await page.getByRole('button', { name: 'Print for learners' }).click();
    const copy = page.locator('.print-task');
    await expect(copy).toContainText('Build a rhino whose head nods');
    await expect(copy).toContainText('Photos (1–3) · needed');
    await expect(copy).toContainText('Learner ID:');
    await expect(copy.locator('tbody tr')).toHaveCount(4); // the library rubric's criteria
    await expect(copy).not.toContainText('Two marks for a working crank.');
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await expect(copy).toHaveCount(0);
    await page.getByRole('button', { name: 'Print with the memo' }).click();
    await expect(page.locator('.print-task')).toContainText('Two marks for a working crank.');
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    // Paper use PU-1: both prints counted for the school, with copies; never the person.
    await expect.poll(() => w.prints.flatMap((x) => x['p_events'] as unknown[]).length).toBe(2);
    const events = w.prints.flatMap(
      (x) => x['p_events'] as { kind: string; copies: number; sheets: number }[]
    );
    expect(events.map((e) => [e.kind, e.copies])).toEqual([
      ['task_brief', 28],
      ['task_staff', 1]
    ]);
    expect(events.every((e) => e.sheets >= 1)).toBe(true);
    expect(w.prints[0]).toMatchObject({ p_org: 'o1', p_class: null });
    expect(JSON.stringify(w.prints)).not.toMatch(/RFS-|Mokoena/);

    await page.locator('summary', { hasText: "Our school's rubrics" }).click();
    await page.getByLabel('Start from').selectOption({ label: 'Robotics project' });
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(page.getByLabel('Rubric name')).not.toHaveValue('');
    await page.getByLabel('Rubric name').fill('Crank rhino rubric');
    await page.getByRole('button', { name: 'Save the rubric' }).click();
    await expect.poll(() => w.calls.length).toBe(1);
    const sent = w.calls[0]?.body as { p_based_on: string; p_kind: string; p_criteria: unknown[] };
    expect(sent).toMatchObject({ p_based_on: 'robotics-project', p_kind: 'rubric', p_org: 'o1' });
    expect(sent.p_criteria).toHaveLength(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  });
});
