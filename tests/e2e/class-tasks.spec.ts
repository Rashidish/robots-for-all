// Formal tasks in a class (assessment ASM-4b2, FR-T4–T6): the teacher gives an approved task to
// the class in pairs with an opening and a due day, and sets photos instead of notes for one
// learner; the learner sees the open task's brief and evidence checklist, never the memo.
// /db/ is faked.
import { readFileSync } from 'node:fs';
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
  await page.getByLabel('Opens on', { exact: true }).fill('2027-02-01');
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

test('the teacher marks offline, excuses a learner and releases the marks', async ({
  page,
  context
}) => {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const marks: Record<string, Record<string, unknown>> = {};
  const row = (id: string, nickname: string, handIn: string | null) => ({
    learner_id: id,
    nickname,
    status: null,
    scores: null,
    percent: null,
    reason: null,
    feedback: null,
    submission_id: null,
    version: null,
    staff_code: null,
    marked_at: null,
    released_at: null,
    hand_in_id: handIn,
    hand_in_locked: handIn !== null,
    ...marks[id]
  });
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
        return route.fulfill(
          json([row('l1', 'Thandi R', 'a'.repeat(64)), row('l2', 'Sipho M', null)])
        );
      case '/db/rest/v1/submissions':
        return route.fulfill(
          json([
            {
              submission_items: [
                {
                  type: 'notes',
                  prompt: null,
                  body: 'The crank turns the head.',
                  sheet_code: null,
                  runs: null,
                  object_key: null,
                  description: null
                }
              ]
            }
          ])
        );
      case '/db/rest/v1/rpc/save_mark': {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        calls.push({ fn, body });
        marks[body['p_learner'] as string] = {
          status: body['p_status'],
          scores: body['p_scores'],
          reason: body['p_reason'],
          feedback: body['p_feedback'],
          percent: body['p_status'] === 'marked' ? 75 : null,
          version: 1
        };
        return route.fulfill(json([{ version: 1, percent: 75 }]));
      }
      case '/db/rest/v1/rpc/release_marks':
        calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
        for (const m of Object.values(marks)) m['released_at'] = '2027-02-10T08:00:00Z';
        return route.fulfill(json(2));
      case '/db/rest/v1/rpc/task_moderations':
        return route.fulfill(
          json([
            {
              id: 'm1',
              layer: 'school',
              signer: null,
              outcome: 'adjust',
              report: 'Check question 2 for everyone.',
              staff_code: 'RFS-AB12-CD34-E',
              signed_at: '2027-02-11T08:00:00Z',
              teacher_done_at: calls.some((c) => c.fn === 'moderation_done')
                ? '2027-02-12T08:00:00Z'
                : null,
              sample: [
                {
                  learner_id: 'l1',
                  nickname: 'Thandi R',
                  status: 'marked',
                  percent: 80,
                  moderated: 70,
                  note: 'Q2 marked too high'
                }
              ]
            }
          ])
        );
      case '/db/rest/v1/rpc/moderation_done':
        calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
        return route.fulfill(json(null));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  await page.locator('summary', { hasText: 'Formal tasks for this class' }).click();
  await page.locator('summary', { hasText: 'Markbook' }).click();
  await expect(page.getByText('Thandi R · not marked yet')).toBeVisible();
  await page.getByRole('button', { name: 'Mark', exact: true }).first().click();
  await expect(page.getByText('The crank turns the head.')).toBeVisible();
  await page.getByLabel('Question 1').fill('8');
  await page.getByRole('button', { name: 'Add a question' }).click();
  await page.getByLabel('Question 2').fill('7');
  await expect(page.getByText('Total: 15 out of 20')).toBeVisible();
  await expect(page.getByText('75%', { exact: true })).toBeVisible();
  await page.getByLabel('Feedback for the learner').fill('Strong crank; label the parts.');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Save mark' }).click();
  await expect(page.getByText('Thandi R · 75% · waiting to send')).toBeVisible();
  expect(calls).toHaveLength(0);
  await context.setOffline(false);
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]?.body).toMatchObject({
    p_allocation: 'a1',
    p_learner: 'l1',
    p_base: 0,
    p_status: 'marked',
    p_scores: { kind: 'marks', marks: [8, 7] },
    p_reason: null,
    p_feedback: 'Strong crank; label the parts.'
  });
  await expect(page.getByText('Thandi R · 75%', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Mark', exact: true }).nth(1).click();
  await expect(page.getByText('Nothing handed in.')).toBeVisible();
  await page.getByLabel('Excused').check();
  await page.getByLabel('Kind of reason').selectOption({ label: 'Illness' });
  await page.getByRole('button', { name: 'Save mark' }).click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]?.body).toMatchObject({
    p_learner: 'l2',
    p_status: 'excused',
    p_scores: null,
    p_reason: 'illness'
  });
  await page.getByRole('button', { name: 'Release marks to learners' }).click();
  await expect(page.getByText('2 mark(s) released.')).toBeVisible();
  expect(calls[2]).toEqual({ fn: 'release_marks', body: { p_allocation: 'a1' } });

  // The school moderation's report: the moderator's mark beside the teacher's (ASM-6c1).
  await expect(page.getByText('Moderated on 2027-02-11 by RFS-AB12-CD34-E')).toBeVisible();
  await expect(page.getByText('Thandi R · you: 80% · moderator: 70%')).toBeVisible();
  await page.getByRole('button', { name: "I've made the changes" }).click();
  await expect(page.getByText('Thank you. The task can now be signed off.')).toBeVisible();
  expect(calls[3]).toEqual({ fn: 'moderation_done', body: { p_moderation: 'm1' } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('the teacher sees term and year marks to date, offline after one visit', async ({ page }) => {
  const pack = JSON.parse(
    readFileSync('content/assessment-packs/intermediate/2027.json', 'utf8')
  ) as {
    phase: string;
    year: number;
    version: string;
    grades: number[];
    kind: string;
    reporting: unknown;
    schemes: {
      id: string;
      label: string;
      default?: boolean;
      year_mark: unknown;
      terms: { term: number; slots: { id: string; type: string }[] }[];
    }[];
  };
  const scheme = pack.schemes.find((s) => s.default);
  if (!scheme) throw new Error('no default scheme');
  const mark = (
    id: string,
    nickname: string,
    slot: string,
    status: string,
    percent: number | null
  ) => ({
    learner_id: id,
    nickname,
    year: 2027,
    grade: 5,
    slot_id: slot,
    status,
    percent,
    released: false
  });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/assessment-packs.json', (route) =>
    route.fulfill(
      json({
        rubrics: [],
        packs: [
          {
            phase: pack.phase,
            year: pack.year,
            version: pack.version,
            grades: pack.grades,
            kind: pack.kind,
            scheme: scheme.id,
            label: scheme.label,
            pending: true,
            slots: [],
            reporting: pack.reporting,
            year_mark: scheme.year_mark,
            terms: scheme.terms.map((t) => ({
              term: t.term,
              slots: t.slots.map((x) => ({ id: x.id, type: x.type }))
            }))
          }
        ]
      })
    )
  );
  // The `named_records` legal switch (migration 0091): off until the lawyer signs off.
  let namedRecords = false;
  const sheets: unknown[] = [];
  const admissions: unknown[] = [];
  await page.route('**/cert/admission', async (route) => {
    admissions.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  await page.route(/\/cert\/(record-sheet|sa-sams)$/, async (route) => {
    sheets.push({
      path: new URL(route.request().url()).pathname,
      ...route.request().postDataJSON()
    });
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'application/pdf' },
      body: '%PDF-1.7\n'
    });
  });
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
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
          json([{ ...TASK, allocation_id: 'a1', mode: 'individual', is_open: false }])
        );
      case '/db/rest/v1/rpc/legal_switch_on':
        return route.fulfill(json(namedRecords));
      case '/db/rest/v1/rpc/class_admission_state':
        return namedRecords
          ? route.fulfill(
              json(
                KIDS.map((k, i) => ({
                  learner_id: k.learner_id,
                  nickname: k.nickname,
                  learner_code: k.learner_code,
                  has_number: i === 0 || admissions.length > 0
                }))
              )
            )
          : route.fulfill({ ...json({ message: 'named records are switched off' }), status: 403 });
      case '/db/rest/v1/rpc/class_marks':
        return route.fulfill(
          json([
            mark('l1', 'Thandi R', 't1-test', 'marked', 70),
            mark('l1', 'Thandi R', 't1-practical', 'marked', 80),
            mark('l2', 'Sipho M', 't1-test', 'missing', null),
            mark('l2', 'Sipho M', 't1-practical', 'excused', null)
          ])
        );
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  const open = async () => {
    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Grade 5A' }).click();
    await page.locator('summary', { hasText: 'Formal tasks for this class' }).click();
    await page.locator('summary', { hasText: 'Term and year marks' }).click();
  };
  await open();
  await expect(page.getByRole('heading', { name: 'Grade 5, 2027' })).toBeVisible();
  await expect(page.getByText('Thandi R · Year: 75% · 6 · Meritorious achievement')).toBeVisible();
  await expect(page.getByText('Term 1: 75% · 6').first()).toBeVisible();
  await expect(page.getByText('Sipho M · Year: 0% · 1 · Not achieved')).toBeVisible();
  await expect(page.getByText(/1 excused · 1 missing \(counted as 0\)/)).toBeVisible();
  await expect(page.getByText('A missing task: not yet eligible for the examination.')).toHaveCount(
    1
  );
  await expect(page.getByText('The weighting is still waiting for the district')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  // Switched off: no names anywhere, and no way to print them.
  await expect(page.getByRole('button', { name: 'Print the record sheet' })).toHaveCount(0);

  // Once the owner switches it on, the teacher prints the record sheet from the certificate service.
  namedRecords = true;
  await open();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Print the record sheet' }).click();
  expect((await download).suggestedFilename()).toBe('record-sheet.pdf');
  const sams = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Print the SA-SAMS capture sheet' }).click();
  expect((await sams).suggestedFilename()).toBe('sa-sams-sheet.pdf');
  expect(sheets).toEqual([
    { path: '/cert/record-sheet', class: 'c1', language: 'en' },
    { path: '/cert/sa-sams', class: 'c1', language: 'en' }
  ]);

  // Admission numbers, where the school keeps them: typed, locked by the certificate service,
  // never shown again.
  await page.locator('summary', { hasText: 'Admission numbers' }).click();
  const second = KIDS[1] as { learner_id: string; nickname: string };
  await page.getByLabel(`Admission number: ${second.nickname}`).fill('2027/0145');
  await page
    .getByRole('listitem')
    .filter({ hasText: second.nickname })
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  expect(admissions).toEqual([{ class: 'c1', learner: second.learner_id, number: '2027/0145' }]);
  await expect(page.getByLabel(`Admission number: ${second.nickname}`)).toHaveValue('');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('0145');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);

  // Offline after one visit: the list comes from the phone.
  await page.route('**/db/rest/v1/rpc/class_marks', (route) => route.abort());
  await open();
  await expect(page.getByText(/Offline: as on \d{4}-\d{2}-\d{2}/)).toBeVisible();
  await expect(page.getByText('Thandi R · Year: 75% · 6 · Meritorious achievement')).toBeVisible();
});

test('after sign-off the teacher asks the DH to approve a change, with why', async ({ page }) => {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    const asked = calls.length > 0;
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
          json([{ ...TASK, allocation_id: 'a1', mode: 'individual', is_open: true }])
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
        return route.fulfill(
          json([
            {
              learner_id: 'l2',
              nickname: 'Sipho M',
              status: 'missing',
              scores: null,
              percent: null,
              reason: null,
              feedback: null,
              submission_id: null,
              version: 1,
              staff_code: 'RFS-XY12-ZW34-K',
              marked_at: '2027-02-10T08:00:00Z',
              released_at: null,
              hand_in_id: null,
              hand_in_locked: null
            }
          ])
        );
      case '/db/rest/v1/rpc/task_signoff_state':
        return route.fulfill(
          json([{ signed_at: '2027-02-12T08:00:00Z', waiting: asked ? ['l2'] : [] }])
        );
      case '/db/rest/v1/rpc/request_mark_change':
        calls.push({ fn, body: route.request().postDataJSON() as Record<string, unknown> });
        return route.fulfill(json('ch1'));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  await page.locator('summary', { hasText: 'Formal tasks for this class' }).click();
  await page.locator('summary', { hasText: 'Markbook' }).click();
  await expect(page.getByText(/Signed off on 2027-02-12/)).toBeVisible();
  await page.getByRole('button', { name: 'Mark', exact: true }).click();
  await page.getByLabel('Marked').check();
  await page.getByLabel('Question 1').fill('12');
  await page.getByLabel('Why this mark changes').fill('Found the hand-in in the wrong pile.');
  await page.getByRole('button', { name: 'Ask the DH to approve' }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]?.body).toMatchObject({
    p_allocation: 'a1',
    p_learner: 'l2',
    p_base: 1,
    p_status: 'marked',
    p_scores: { kind: 'marks', marks: [12] },
    p_why: 'Found the hand-in in the wrong pile.'
  });
  await expect(page.getByText('Sent to the DH for approval.')).toBeVisible();
  await expect(page.getByText('Sipho M · Missing · change waiting for the DH')).toBeVisible();
});

test('the teacher file prints by Learner ID, with notes and the evidence appendix', async ({
  page
}) => {
  const FILE = {
    school: 'Sizwe Primary',
    emis: '500123456',
    class: 'Grade 5A',
    made_at: '2027-02-14T08:00:00Z',
    learners: KIDS.map((k) => k.learner_code),
    programmes: [
      {
        year: 2027,
        grade: 5,
        scheme_id: 'caps-2025',
        pack_version: '0.1',
        status: 'approved',
        slots: [
          {
            id: 't1-practical',
            term: 1,
            type: 'practical',
            share: 7.5,
            title: 'Crank rhino',
            week: 8
          }
        ],
        approved_by: 'RFS-AB12-CD34-E',
        approved_at: '2027-01-20T08:00:00Z'
      }
    ],
    tasks: [
      {
        allocation_id: 'a1',
        slot_id: 't1-practical',
        grade: 5,
        year: 2027,
        title: 'Crank rhino build',
        version: 1,
        topic: 'Mechanisms',
        caps_codes: ['R.5'],
        marks: 20,
        duration_minutes: 90,
        brief: 'Build a rhino whose head nods when you turn the crank.',
        memo: 'Award 2 marks for a working crank.',
        rubric_id: null,
        lesson_id: 'p1-crank-01',
        evidence: EVIDENCE,
        resources: null,
        opens_at: '2027-02-01T06:00:00Z',
        due_at: '2027-02-08T15:00:00Z',
        approved_by: 'RFS-AB12-CD34-E',
        approved_at: '2027-01-25T08:00:00Z',
        signed_by: 'RFS-AB12-CD34-E',
        signed_at: '2027-02-12T08:00:00Z',
        results: [
          { learner_code: 'RFA-AB12-CD30-E', status: 'marked', percent: 80 },
          { learner_code: 'RFA-AB12-CD31-E', status: 'excused', percent: null }
        ],
        moderations: [
          {
            layer: 'school',
            outcome: 'accept',
            report: 'Well marked against the memo.',
            staff_code: 'RFS-AB12-CD34-E',
            signer: null,
            signed_at: '2027-02-11T08:00:00Z',
            teacher_done_at: null,
            sample: [{ learner_code: 'RFA-AB12-CD30-E', percent: 80, moderated: 78, note: null }]
          }
        ]
      }
    ],
    interventions: [
      {
        learner_code: 'RFA-AB12-CD31-E',
        note: 'Extra practice with gears at break.',
        staff_code: 'RFS-AB12-CD99-E',
        written_at: '2027-02-03T08:00:00Z'
      }
    ],
    opt_in: {
      statement_version: '0.3',
      accepted_at: '2026-12-01T08:00:00Z',
      accepted_by: 'RFS-AB12-CD00-E',
      confirmed_year: 2027,
      formal: true,
      ai_moderation: false,
      scans: false,
      admission_numbers: false
    }
  };
  const notes: unknown[] = [];
  const schoolPrints: unknown[] = [];
  await page.addInitScript((s) => {
    localStorage.setItem('rfa-session', s);
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed++;
    };
  }, SESSION);
  await page.route('**/files/links', (route) =>
    route.fulfill(
      json({ links: { 'sub/p/1': '/files/get/sub/p/1', 'sub/c/1': '/files/get/sub/c/1' } })
    )
  );
  await page.route('**/files/get/sub/p/1', (route) => route.fulfill({ status: 404 }));
  await page.route('**/files/get/sub/c/1', (route) =>
    route.fulfill(
      json({
        program: {
          version: 1,
          handlers: [{ type: 'on_start', body: [{ type: 'show_icon', icon: 'HAPPY' }] }]
        }
      })
    )
  );
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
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
          json([{ ...TASK, allocation_id: 'a1', mode: 'individual', is_open: false }])
        );
      case '/db/rest/v1/rpc/teacher_file':
        return route.fulfill(json(FILE));
      case '/db/rest/v1/rpc/class_intervention_notes':
        return route.fulfill(json([]));
      case '/db/rest/v1/rpc/add_intervention_note':
        notes.push(route.request().postDataJSON());
        return route.fulfill(json('n1'));
      case '/db/rest/v1/rpc/count_school_prints':
        schoolPrints.push(route.request().postDataJSON());
        return route.fulfill(json(1));
      case '/db/rest/v1/rpc/teacher_file_evidence':
        return route.fulfill(
          json([
            {
              allocation_id: 'a1',
              learner_code: 'RFA-AB12-CD30-E',
              type: 'notes',
              body: 'The head nods when I turn it.',
              sheet_code: null,
              runs: null,
              object_key: null,
              description: null
            },
            {
              allocation_id: 'a1',
              learner_code: 'RFA-AB12-CD30-E',
              type: 'photo',
              body: null,
              sheet_code: null,
              runs: null,
              object_key: 'sub/p/1',
              description: 'The rhino from the side'
            },
            {
              allocation_id: 'a1',
              learner_code: 'RFA-AB12-CD30-E',
              type: 'code',
              body: null,
              sheet_code: null,
              runs: true,
              object_key: 'sub/c/1',
              description: null
            }
          ])
        );
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  const open = async () => {
    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Grade 5A' }).click();
    await page.locator('summary', { hasText: 'Formal tasks for this class' }).click();
    await page.locator('summary', { hasText: 'Teacher file' }).click();
  };
  await open();
  const file = page.locator('article.file');
  await expect(file).toContainText('Sizwe Primary · 500123456 · Grade 5A');
  await expect(file).toContainText('Pre-moderated: approved by RFS-AB12-CD34-E on 2027-01-25');
  await expect(file).toContainText('Award 2 marks for a working crank.');
  await expect(file).toContainText('Week 8 · Crank rhino build · Mechanisms · R.5');
  await expect(file).toContainText('RFA-AB12-CD30-E · teacher: 80% · moderator: 78%');
  await expect(file).toContainText('RFA-AB12-CD31-E · 2027-02-03 · RFS-AB12-CD99-E');
  // Learner IDs only: never a nickname in the file.
  for (const k of KIDS) await expect(file).not.toContainText(k.nickname);

  // An intervention note, chosen by nickname on screen.
  await page.getByRole('combobox', { name: /^Learner/ }).selectOption({ label: 'Sipho M' });
  await page.getByLabel('Support given').fill('Read the brief aloud with him.');
  await page.getByRole('button', { name: 'Save the note' }).click();
  await expect(page.getByText('Note saved.')).toBeVisible();
  expect(notes).toEqual([
    { p_class: 'c1', p_learner: 'l2', p_note: 'Read the brief aloud with him.' }
  ]);

  // The evidence appendix: photos and the program as MicroPython.
  await page.getByLabel(/Add the evidence appendix/).check();
  await expect(file).toContainText('The head nods when I turn it.');
  await expect(file.locator('pre')).toContainText('display.show(Image.HAPPY)');
  await expect(file.getByRole('img', { name: 'The rhino from the side' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Print the teacher file' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  // Paper use PU-1: counted for the class's school, with its estimated sheets.
  await expect.poll(() => schoolPrints.length).toBe(1);
  expect(schoolPrints[0]).toMatchObject({
    p_class: 'c1',
    p_org: null,
    p_events: [{ item: 'teacher-file', kind: 'teacher_file', copies: 1 }]
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);

  // Offline after one visit: the file comes from the phone.
  await page.route('**/db/rest/v1/rpc/teacher_file', (route) => route.abort());
  await open();
  await expect(page.getByText(/Offline: as on \d{4}-\d{2}-\d{2}/).last()).toBeVisible();
  await expect(file).toContainText('Award 2 marks for a working crank.');
});

test('the teacher reports a possible irregularity and the mark shows as held', async ({ page }) => {
  const recorded: unknown[] = [];
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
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
        return route.fulfill(
          json([
            {
              learner_id: 'l1',
              nickname: 'Thandi R',
              status: 'marked',
              scores: { kind: 'marks', marks: [16] },
              percent: 80,
              reason: null,
              feedback: 'Good build.',
              submission_id: null,
              version: 1,
              staff_code: 'RFS-AB12-CD99-E',
              marked_at: '2027-02-09T08:00:00Z',
              released_at: null,
              hand_in_id: null,
              hand_in_locked: false
            }
          ])
        );
      case '/db/rest/v1/rpc/held_marks':
        return route.fulfill(json(recorded.length ? [{ learner_id: 'l1' }] : []));
      case '/db/rest/v1/rpc/record_irregularity':
        recorded.push(route.request().postDataJSON());
        return route.fulfill(json('i1'));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  await page.locator('summary', { hasText: 'Formal tasks for this class' }).click();
  await page.locator('summary', { hasText: 'Markbook' }).click();
  await page.getByRole('button', { name: 'Mark', exact: true }).first().click();
  await page.locator('summary', { hasText: 'Report a possible irregularity' }).click();
  await page.getByLabel('What kind').selectOption({ label: 'Someone else did the task' });
  await page.getByLabel('What happened').fill('An older learner built the rhino at break.');
  await page.getByRole('button', { name: 'Record it' }).click();
  await expect(page.getByText('Recorded. The mark is held until the SMT decides.')).toBeVisible();
  expect(recorded).toEqual([
    {
      p_allocation: 'a1',
      p_learner: 'l1',
      p_kind: 'impersonation',
      p_account: 'An older learner built the rhino at break.'
    }
  ]);
  await expect(page.locator('.rows li').first()).toContainText('held: irregularity open');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});
