import { expect, test } from '@playwright/test';

// The programme of assessment (assessment spec §5.2, ASM-4a): a teacher plans Grade 5 from the
// pack and submits it; the DH approves it and publishes the plan; a parent reads the plan.
const session = () => {
  localStorage.setItem(
    'rfa-session',
    JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
  );
};

test.describe('programme of assessment', () => {
  test('a teacher fills in Grade 5 and submits it to the SMT', async ({ page }) => {
    const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
    const calls: { fn: string; body: Record<string, unknown> }[] = [];
    await page.addInitScript(session);
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const reply = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
      switch (url.pathname) {
        case '/db/rest/v1/adults':
          return reply([{ display_name: 'Ms Mokoena' }]);
        case '/db/rest/v1/organisation_staff':
          return reply([{ role: 'teacher', organisations: org }]);
        case '/db/rest/v1/rpc/formal_status':
          return reply([{ active: true, current_version: '0.3', i_am_principal: false }]);
        case '/db/rest/v1/rpc/school_programmes': {
          const saved = calls.find((c) => c.fn === 'save_programme');
          return reply(
            saved
              ? [
                  {
                    id: 'p1',
                    grade: 5,
                    slots: saved.body['p_slots'],
                    status: calls.some((c) => c.fn === 'submit_programme') ? 'submitted' : 'draft',
                    change_pending: false,
                    return_note: null,
                    submitted_at: '2026-12-05T08:00:00Z',
                    published_at: null,
                    i_saved: true
                  }
                ]
              : []
          );
        }
        case '/db/rest/v1/rpc/save_programme':
        case '/db/rest/v1/rpc/submit_programme':
          calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
          return reply('p1');
        default:
          return reply(url.pathname.includes('/rpc/') ? null : []);
      }
    });

    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Programme of assessment' }).click();
    await page.getByLabel('Grade', { exact: true }).selectOption({ label: 'Grade 5' });
    const save = page.getByRole('button', { name: 'Save the programme' });
    await expect(save).toBeDisabled();
    await expect(page.getByText('Give every task a title and a week.')).toBeVisible();
    const titles = page.getByLabel('Task title');
    const weeks = page.getByLabel('Week of the term');
    const n = await titles.count();
    expect(n).toBeGreaterThan(4);
    for (let i = 0; i < n; i++) {
      await titles.nth(i).fill(`Task ${i + 1}`);
      await weeks.nth(i).selectOption(String((i % 10) + 1));
    }
    await save.click();
    await expect.poll(() => calls.length).toBe(1);
    const body = calls[0]?.body ?? {};
    expect(body).toMatchObject({ p_org: 'o1', p_grade: 5, p_phase: 'intermediate' });
    const slots = body['p_slots'] as { id: string; title: string; week: number; share: number }[];
    expect(slots).toHaveLength(n);
    expect(slots[0]).toMatchObject({ title: 'Task 1', week: 1 });
    expect(Object.keys(slots[0] ?? {}).sort()).toEqual([
      'id',
      'share',
      'term',
      'title',
      'type',
      'week'
    ]);
    await expect(page.getByText('Draft: not submitted to the SMT yet.')).toBeVisible();
    await page.getByRole('button', { name: 'Submit to the SMT' }).click();
    await expect.poll(() => calls.length).toBe(2);
    expect(calls[1]).toEqual({ fn: 'submit_programme', body: { p_id: 'p1' } });
    await expect(page.getByText('Submitted to the SMT on 2026-12-05.')).toBeVisible();
    // A teacher sees no SMT section.
    await expect(page.getByRole('heading', { name: 'For the SMT' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  });

  test('the DH approves and publishes; a parent reads the plan', async ({ page }) => {
    const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
    const slots = [
      { id: 't1-test', term: 1, type: 'test', share: 7.5, title: 'Algorithms test', week: 6 },
      { id: 't1-practical', term: 1, type: 'practical', share: 7.5, title: 'Crank rhino', week: 8 }
    ];
    const calls: string[] = [];
    await page.addInitScript(session);
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const reply = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
      switch (url.pathname) {
        case '/db/rest/v1/adults':
          return reply([{ display_name: 'Mr Zulu' }]);
        case '/db/rest/v1/organisation_staff':
          return reply([{ role: 'dh', organisations: org }]);
        case '/db/rest/v1/rpc/formal_status':
          return reply([{ active: true, current_version: '0.3', i_am_principal: false }]);
        case '/db/rest/v1/rpc/school_programmes':
          return reply([
            {
              id: 'p1',
              grade: 5,
              slots,
              status: calls.includes('approve_programme') ? 'approved' : 'submitted',
              change_pending: false,
              return_note: null,
              saved_by_code: 'RFS-AAAA-BBBB-C',
              submitted_at: '2026-12-01T08:00:00Z',
              approved_by_code: 'RFS-DDDD-EEEE-F',
              approved_at: '2026-12-05T08:00:00Z',
              published_at: calls.includes('publish_plan') ? '2026-12-05T09:00:00Z' : null,
              i_saved: false
            }
          ]);
        case '/db/rest/v1/rpc/approve_programme':
        case '/db/rest/v1/rpc/publish_plan':
          calls.push(fn);
          return reply(1);
        case '/db/rest/v1/rpc/my_assessment_plans':
          return reply([
            {
              school: 'Sizwe Primary',
              year: 2027,
              grade: 5,
              slots,
              published_at: '2026-12-05T09:00:00Z'
            }
          ]);
        default:
          return reply(url.pathname.includes('/rpc/') ? null : []);
      }
    });

    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Programme of assessment' }).click();
    await expect(page.getByRole('heading', { name: 'For the SMT' })).toBeVisible();
    await expect(page.getByText('Week 6 · Test: Algorithms test', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Approve' }).click();
    await expect.poll(() => calls).toEqual(['approve_programme']);
    await expect(page.getByText(/1 approved programme\(s\) not published yet/)).toBeVisible();
    await page.getByRole('button', { name: 'Publish the school assessment plan' }).click();
    await expect.poll(() => calls).toEqual(['approve_programme', 'publish_plan']);
    await expect(
      page.getByText(/Published in the school assessment plan on 2026-12-05/)
    ).toBeVisible();

    await page.goto('/plan/');
    await expect(
      page.getByRole('heading', { name: 'Sizwe Primary · 2027 · Grade 5' })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Term 1' })).toBeVisible();
    await expect(page.getByText('Week 8 · Practical task: Crank rhino')).toBeVisible();
    await expect(
      page.getByText('The school does not use AI to moderate formal assessment.')
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  });
});

test('a DH signs off a task’s marks and approves a change asked after sign-off', async ({
  page
}) => {
  const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let recentRefused = false;
  await page.addInitScript(session);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    const signed = calls.some((c) => c.fn === 'sign_off_marks');
    const decided = calls.some((c) => c.fn === 'decide_mark_change');
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([{ role: 'dh', organisations: org }]);
      case '/db/rest/v1/rpc/formal_status':
        return reply([{ active: true, current_version: '0.3', i_am_principal: false }]);
      case '/db/rest/v1/rpc/school_signoffs':
        return reply([
          {
            allocation_id: 'a1',
            class_name: 'Grade 5A',
            title: 'Crank rhino build',
            given: 2,
            marked: 2,
            signed_at: signed ? '2027-02-12T08:00:00Z' : null,
            signed_staff: signed ? 'RFS-AB12-CD34-E' : null
          },
          {
            allocation_id: 'a2',
            class_name: 'Grade 5B',
            title: 'Crank rhino build',
            given: 3,
            marked: 1,
            signed_at: null,
            signed_staff: null
          }
        ]);
      case '/db/rest/v1/rpc/school_mark_changes':
        return reply(
          decided
            ? []
            : [
                {
                  id: 'ch1',
                  class_name: 'Grade 5C',
                  title: 'Crank rhino build',
                  nickname: 'Sipho M',
                  old_status: 'missing',
                  old_percent: null,
                  status: 'marked',
                  percent: 60,
                  why: 'Found the hand-in in the wrong pile.',
                  requested_staff: 'RFS-XY12-ZW34-K',
                  requested_at: '2027-02-13T08:00:00Z',
                  mine: false
                }
              ]
        );
      case '/db/rest/v1/rpc/sign_off_marks': {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        if (!recentRefused) {
          recentRefused = true;
          return reply({ message: 'recent sign-in needed', code: '42501' }, 403);
        }
        calls.push({ fn, body });
        return reply('2027-02-12T08:00:00Z');
      }
      case '/db/rest/v1/rpc/decide_mark_change':
        calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
        return reply(null);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Sign off marks' }).click();
  await expect(page.getByText('2 of 2 marked')).toBeVisible();
  await expect(page.getByText('1 of 3 marked')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign off' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Sign off' }).click();
  await page.getByLabel('Type your name as it is on your account').fill('Nomsa Dlamini');
  await page.getByRole('button', { name: 'Sign off' }).click();
  await expect(page.getByText('For this, sign in again with a new code')).toBeVisible();
  await page.getByRole('button', { name: 'Sign off' }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]?.body).toEqual({ p_allocation: 'a1', p_typed_name: 'Nomsa Dlamini' });
  await expect(page.getByText('Signed off on 2027-02-12 (RFS-AB12-CD34-E)')).toBeVisible();

  await expect(page.getByText('From Missing to 60% · asked by RFS-XY12-ZW34-K')).toBeVisible();
  await expect(page.getByText('Found the hand-in in the wrong pile.')).toBeVisible();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]?.body).toEqual({ p_change: 'ch1', p_approve: true });
  await expect(page.getByText('Change approved.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('a DH who doesn’t teach the class moderates a sample and signs the report', async ({
  page
}) => {
  const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  await page.addInitScript(session);
  const kid = (id: string, nickname: string, code: string, percent: number) => ({
    learner_id: id,
    nickname,
    learner_code: code,
    status: 'marked',
    percent
  });
  const kids = [
    kid('l1', 'Thandi R', 'RFA-AB12-CD30-E', 80),
    kid('l2', 'Sipho M', 'RFA-AB12-CD31-E', 50),
    kid('l3', 'Lindi K', 'RFA-AB12-CD32-E', 65)
  ];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    const started = calls.some((c) => c.fn === 'start_moderation');
    const signed = calls.some((c) => c.fn === 'sign_moderation');
    const saved = (id: string) =>
      calls.find((c) => c.fn === 'save_moderation_mark' && c.body['p_learner'] === id)?.body;
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([{ role: 'dh', organisations: org }]);
      case '/db/rest/v1/rpc/formal_status':
        return reply([{ active: true, current_version: '0.3', i_am_principal: false }]);
      case '/db/rest/v1/rpc/school_signoffs':
        return reply([
          {
            allocation_id: 'a1',
            class_name: 'Grade 5A',
            title: 'Crank rhino build',
            given: 3,
            marked: 3,
            signed_at: null,
            signed_staff: null,
            moderation: signed ? 'waiting' : started ? 'open' : null,
            may_moderate: true
          }
        ]);
      case '/db/rest/v1/rpc/moderation_candidates':
        return reply(kids);
      case '/db/rest/v1/rpc/task_moderations':
        return reply(
          started
            ? [
                {
                  id: 'm1',
                  layer: 'school',
                  started_at: '2027-02-10T08:00:00Z',
                  outcome: signed ? 'adjust' : null,
                  report: signed ? 'Check question 2 for everyone.' : null,
                  staff_code: signed ? 'RFS-AB12-CD34-E' : null,
                  signed_at: signed ? '2027-02-11T08:00:00Z' : null,
                  teacher_done_at: null,
                  mine: true,
                  sample: [kids[0], kids[1]].map((k) => ({
                    ...k,
                    feedback: 'Good build.',
                    hand_in_id: k?.learner_id === 'l1' ? 'h1' : null,
                    moderated: (saved(k?.learner_id ?? '')?.['p_percent'] as number) ?? null,
                    note: null
                  }))
                }
              ]
            : []
        );
      case '/db/rest/v1/submissions':
        return reply([
          {
            submission_items: [
              {
                type: 'notes',
                body: 'The head nods when I turn it.',
                sheet_code: null,
                runs: null,
                object_key: null,
                description: null
              }
            ]
          }
        ]);
      case '/db/rest/v1/rpc/start_moderation':
      case '/db/rest/v1/rpc/save_moderation_mark':
      case '/db/rest/v1/rpc/sign_moderation':
        calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
        return reply(fn === 'start_moderation' ? 'm1' : null);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Sign off marks' }).click();
  await page.locator('summary', { hasText: 'Moderation' }).click();
  await page.getByLabel(/Thandi R · RFA-AB12-CD30-E · 80%/).check();
  await page.getByLabel(/Sipho M/).check();
  await page.getByRole('button', { name: 'Start moderation' }).click();
  await expect.poll(() => calls[0]?.body).toEqual({ p_allocation: 'a1', p_sample: ['l1', 'l2'] });
  await expect(page.getByText('Moderation open')).toBeVisible();

  // The work and the teacher's mark side by side; the moderator's own mark goes in its layer.
  await page.getByRole('button', { name: 'See the work' }).click();
  await expect(page.getByText('The head nods when I turn it.')).toBeVisible();
  const items = page.locator('.moderation li');
  await expect(items.nth(0)).toContainText('Thandi R · RFA-AB12-CD30-E · Teacher: 80%');
  await items.nth(0).getByLabel('Your mark (%)').fill('70');
  await items.nth(0).getByLabel('Note for the teacher (optional)').fill('Q2 marked too high');
  await items.nth(0).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved: 70%')).toBeVisible();
  await items.nth(1).getByLabel('Your mark (%)').fill('50');
  await items.nth(1).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved: 50%')).toBeVisible();
  expect(calls.find((c) => c.fn === 'save_moderation_mark')?.body).toEqual({
    p_moderation: 'm1',
    p_learner: 'l1',
    p_percent: 70,
    p_note: 'Q2 marked too high'
  });

  await page.getByLabel(/Adjust: the teacher changes/).check();
  await page
    .getByLabel('Report with developmental feedback for the teacher')
    .fill('Check question 2 for everyone.');
  await page.getByLabel('Type your name as it is on your account').fill('Nomsa Dlamini');
  await page.getByRole('button', { name: 'Sign the report' }).click();
  await expect.poll(() => calls.at(-1)?.fn).toBe('sign_moderation');
  expect(calls.at(-1)?.body).toEqual({
    p_moderation: 'm1',
    p_outcome: 'adjust',
    p_report: 'Check question 2 for everyone.',
    p_typed_name: 'Nomsa Dlamini'
  });
  await expect(page.getByText("Moderated: waiting for the teacher's changes")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('the DH reads the irregularity log and clears a report someone else recorded', async ({
  page
}) => {
  const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  await page.addInitScript(session);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    const decided = calls.find((c) => c.fn === 'decide_irregularity');
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([{ role: 'dh', organisations: org }]);
      case '/db/rest/v1/rpc/formal_status':
        return reply([{ active: true, current_version: '0.3', i_am_principal: false }]);
      case '/db/rest/v1/rpc/school_signoffs':
        return reply([]);
      case '/db/rest/v1/rpc/school_irregularities':
        return reply([
          {
            id: 'i1',
            class_name: 'Grade 5A',
            title: 'Crank rhino build',
            learner_code: 'RFA-AB12-CD30-E',
            nickname: 'Thandi R',
            kind: 'copying',
            account: 'The program is the same, block for block, as another learner’s.',
            reported_staff: 'RFS-AB12-CD99-E',
            reported_at: '2027-02-09T08:00:00Z',
            state: decided ? 'cleared' : 'open',
            decision: decided ? decided.body['p_decision'] : null,
            decided_staff: decided ? 'RFS-AB12-CD34-E' : null,
            decided_at: decided ? '2027-02-10T08:00:00Z' : null,
            i_reported: false
          }
        ]);
      case '/db/rest/v1/rpc/decide_irregularity':
        calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
        return reply(null);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });
  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Sign off marks' }).click();
  await page.locator('summary', { hasText: 'Irregularity log' }).click();
  await expect(
    page.getByText('Thandi R · RFA-AB12-CD30-E · Grade 5A · Crank rhino build')
  ).toBeVisible();
  await expect(
    page.getByText(/Copying another learner's work · recorded by RFS-AB12-CD99-E/)
  ).toBeVisible();
  await page
    .getByLabel('Decision and what follows')
    .fill('Spoke to both learners; the work is their own.');
  await page.getByRole('button', { name: 'Clear: the mark stands' }).click();
  await expect(page.getByText('Decided by RFS-AB12-CD34-E on 2027-02-10')).toBeVisible();
  expect(calls).toEqual([
    {
      fn: 'decide_irregularity',
      body: {
        p_id: 'i1',
        p_state: 'cleared',
        p_decision: 'Spoke to both learners; the work is their own.'
      }
    }
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('the SMT sees the school’s paper and what moving online saves (paper use PU-3)', async ({
  page
}) => {
  const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
  await page.addInitScript(session);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([{ role: 'principal', organisations: org }]);
      case '/db/rest/v1/rpc/formal_status':
        return reply([{ active: true, current_version: '0.3', i_am_principal: true }]);
      case '/db/rest/v1/rpc/school_paper':
        return reply([
          { kind: 'formal_task', sheets: null, on_paper: 30, on_screen: 10 },
          { kind: 'task_brief', sheets: 560, on_paper: null, on_screen: null },
          { kind: 'teacher_file', sheets: 40, on_paper: null, on_screen: null }
        ]);
      case '/db/rest/v1/rpc/paper_factor_list':
        return reply([
          {
            factor: 'sheets_per_tree',
            value: 8000,
            source: 'A published study',
            as_of: '2026-12-01'
          }
        ]);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });
  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Sign off marks' }).click();
  await page.locator('summary', { hasText: 'Paper and online' }).click();
  await expect(page.getByText("Tasks, learners' copy: 560 pages")).toBeVisible();
  await expect(page.getByText('Teacher files: 40 pages')).toBeVisible();
  await expect(
    page.getByText('Moving these online would save 600 pages, about 600 sheets of paper.')
  ).toBeVisible();
  await expect(page.getByText('Estimate: about 0.08 trees.')).toBeVisible();
  await expect(page.getByText('Estimates from: A published study (2026-12-01)')).toBeVisible();
  await expect(
    page.getByText('Formal task work: 30 on paper, 10 on screen · 75% on paper')
  ).toBeVisible();
  // No water or CO₂ estimate: those factors aren't set.
  await expect(page.getByText(/litres|CO₂/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('the principal downloads formal records over 5 years old as CSV (ASM-6e2b)', async ({
  page
}) => {
  const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
  await page.addInitScript(session);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([{ role: 'principal', organisations: org }]);
      case '/db/rest/v1/rpc/formal_status':
        return reply([{ active: true, current_version: '0.3', i_am_principal: true }]);
      case '/db/rest/v1/rpc/formal_archive':
        return reply([
          {
            task: 'Crank rhino build',
            class: 'Grade 5A',
            due_at: '2021-03-01T10:00:00Z',
            delete_after: '2026-05-30',
            learner_id: 'RFA-V0GK-G2VX-4',
            status: 'marked',
            percent: 85.5,
            marked_at: '2021-03-05T09:00:00Z',
            hand_in_locked: true
          }
        ]);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });
  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Sign off marks' }).click();
  await page.locator('summary', { hasText: 'Formal records over 5 years old' }).click();
  await expect(
    page.getByText('1 records to archive. The first are deleted after 2026-05-30.')
  ).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download the archive (CSV)' }).click()
  ]);
  expect(download.suggestedFilename()).toMatch(/^formal-records-archive-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('a parent reads a child’s signed-off report entry (ASM-7b)', async ({ page }) => {
  await page.addInitScript(session);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/my_subject_entries')
      return reply([
        {
          learner_id: 'k1',
          nickname: 'Thandi R',
          school: 'Sizwe Primary',
          class_name: 'Grade 5A',
          language: 'en',
          year: 2027,
          term: 1,
          percent: 74,
          code: 6,
          comment: 'Strong builder; explain the gears more.',
          signed_at: '2027-03-30T09:00:00Z'
        }
      ]);
    return reply(url.pathname.includes('/rpc/') ? null : []);
  });
  await page.goto('/report/');
  await expect(page.getByRole('heading', { name: 'Thandi R' })).toBeVisible();
  await expect(page.getByText('Sizwe Primary · Term 1, 2027')).toBeVisible();
  await expect(page.getByText('74% · code 6 · Meritorious achievement')).toBeVisible();
  await expect(page.getByText('Strong builder; explain the gears more.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});
