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
