// Progress views (M5 step 6): the teacher's grid with spot-check and revoke, and a parent's view
// of their child. /db/ is faked; sheet codes come from the real /sheets.json.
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
const record = (over: Record<string, unknown>) => ({
  id: 'r1',
  learner_id: 'l1',
  lesson_id: 'p1-crank-01',
  sheet_code: 'p1-crank-01-81feed',
  steps_done: 99,
  i_can: [true, true, true],
  built_working: true,
  team_sheet: false,
  recorded_at: '2026-11-25T09:00:00Z',
  checked_at: null,
  revoked_at: null,
  ...over
});

test.describe('progress (M5)', () => {
  test('a teacher sees the grid, spot-checks one record and revokes another', async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    let records = [record({}), record({ id: 'r2', learner_id: 'l2', i_can: [true, false, true] })];
    const calls: unknown[] = [];
    let awards = [{ id: 'a1', learner_id: 'l1', badge_id: 'first-build' }];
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
                name: 'Grade 4B',
                grade_band: '3-4',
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
                ? [
                    { learner_id: 'l1', learners: { nickname: 'Thandi R' } },
                    { learner_id: 'l2', learners: { nickname: 'Rocket' } }
                  ]
                : [{ class_id: 'c1' }, { class_id: 'c1' }]
            )
          );
        case '/db/rest/v1/sheet_records':
          return route.fulfill(json(records));
        case '/db/rest/v1/badge_awards':
          return route.fulfill(json(awards));
        case '/db/rest/v1/rpc/set_badges_need_check':
          calls.push({ needCheck: route.request().postDataJSON() });
          return route.fulfill(json(null));
        case '/db/rest/v1/rpc/revoke_badge':
          calls.push({ revoke: route.request().postDataJSON() });
          awards = [];
          return route.fulfill(json(null));
        case '/db/rest/v1/rpc/check_record': {
          const body = route.request().postDataJSON() as { p_record: string; p_revoke: boolean };
          calls.push(body);
          records = records.map((r) =>
            r.id !== body.p_record
              ? r
              : body.p_revoke
                ? { ...r, revoked_at: '2026-11-25T12:00:00Z' }
                : { ...r, checked_at: '2026-11-25T12:00:00Z' }
          );
          return route.fulfill(json(null));
        }
        default:
          return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
      }
    });

    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Grade 4B' }).click();
    await page.locator('summary', { hasText: /^Progress$/ }).click();
    const table = page.getByRole('table');
    await expect(table.getByRole('columnheader', { name: /Crank/ })).toBeVisible();
    await expect(table.getByRole('button', { name: /Thandi R.*: done$/ })).toHaveText('✓');
    await expect(table.getByRole('button', { name: /Rocket.*Not yet.*1/ })).toHaveText('◐1');

    await table.getByRole('button', { name: /Thandi R/ }).click();
    await page.getByRole('button', { name: 'Mark as checked' }).click();
    await expect(table.getByRole('button', { name: /Thandi R.*checked by a teacher/ })).toHaveText(
      '✔'
    );

    await table.getByRole('button', { name: /Rocket/ }).click();
    await expect(page.getByText(/^Not yet: /)).toBeVisible();
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: /Revoke \(it/ }).click();
    await expect(table.getByRole('button', { name: /Rocket/ })).toHaveCount(0);
    // The class's badge cards, as one PDF.
    let printed: unknown = null;
    await page.route('**/cert/certificates', (route) => {
      printed = route.request().postDataJSON();
      return route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.7' });
    });
    await page.getByLabel('What to print').selectOption('card');
    const cards = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download the PDF' }).click();
    expect((await cards).suggestedFilename()).toBe('badge-cards.pdf');
    expect(printed).toEqual({ class: 'c1', kind: 'card', language: 'en' });
    // Badges need a check, for this class.
    await page.getByLabel(/Badges need a teacher’s or coach’s check/).check();
    // A badge awarded by mistake is revoked.
    await expect(page.getByText(/Thandi R:.*First Build/)).toBeVisible();
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Revoke', exact: true }).click();
    await expect(page.getByText(/Thandi R:.*First Build/)).toHaveCount(0);
    expect(calls).toEqual([
      { p_record: 'r1', p_revoke: false },
      { p_record: 'r2', p_revoke: true },
      { needCheck: { p_class: 'c1', p_on: true } },
      { revoke: { p_award: 'a1' } }
    ]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('a teacher marks Microcontroller basics taught on paper (electronics EL-11)', async ({
    page
  }) => {
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    let marks: { learner_id: string; lesson_id: string }[] = [];
    const calls: unknown[] = [];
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
                name: 'Grade 5B',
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
                ? [
                    { learner_id: 'l1', learners: { nickname: 'Thandi R' } },
                    { learner_id: 'l2', learners: { nickname: 'Rocket' } },
                    { learner_id: 'l3', learners: { nickname: 'Sipho' } }
                  ]
                : [{ class_id: 'c1' }]
            )
          );
        case '/db/rest/v1/sheet_records':
          // Sipho finished Microcontroller basics on the answer sheet.
          return route.fulfill(
            json([record({ id: 'r3', learner_id: 'l3', lesson_id: 'p2-mcu-01', sheet_code: 'x' })])
          );
        case '/db/rest/v1/taught_on_paper':
          return route.fulfill(json(marks));
        case '/db/rest/v1/rpc/mark_taught_on_paper': {
          const body = route.request().postDataJSON() as {
            p_learners: string[] | null;
            p_lesson: string;
          };
          calls.push(body);
          const add = body.p_learners ?? ['l1', 'l2'];
          marks = [...marks, ...add.map((l) => ({ learner_id: l, lesson_id: body.p_lesson }))];
          return route.fulfill(json(add.length));
        }
        case '/db/rest/v1/rpc/unmark_taught_on_paper': {
          const body = route.request().postDataJSON() as { p_learner: string; p_lesson: string };
          calls.push(body);
          marks = marks.filter(
            (m) => m.learner_id !== body.p_learner || m.lesson_id !== body.p_lesson
          );
          return route.fulfill(json(null));
        }
        default:
          return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
      }
    });

    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Grade 5B' }).click();
    await page.locator('summary', { hasText: /^Progress$/ }).click();
    const basics = page.getByRole('region', { name: 'Microcontroller basics' });
    await expect(basics.getByText('Sipho: done (answer sheet)')).toBeVisible();
    const mark = basics.getByRole('button', { name: 'Mark chosen learners as taught on paper' });
    await expect(mark).toBeDisabled();
    await basics.getByLabel(/Thandi R: not yet/).check();
    await mark.click();
    await expect(basics.getByText('Thandi R: taught on paper')).toBeVisible();
    await basics.getByRole('button', { name: 'Take back Thandi R' }).click();
    await expect(basics.getByLabel(/Thandi R: not yet/)).toBeVisible();
    page.once('dialog', (d) => void d.accept());
    await basics.getByRole('button', { name: 'Mark the whole class as taught on paper' }).click();
    await expect(basics.getByText('Rocket: taught on paper')).toBeVisible();
    // Board care (board-care BC-3) is marked the same way, on its own.
    const care = page.getByRole('region', { name: 'Board care' });
    await expect(care.getByLabel(/Rocket: not yet/)).toBeVisible();
    await care.getByLabel(/Rocket: not yet/).check();
    await care.getByRole('button', { name: 'Mark chosen learners as taught on paper' }).click();
    await expect(care.getByText('Rocket: taught on paper')).toBeVisible();
    await expect(care.getByLabel(/Thandi R: not yet/)).toBeVisible();
    expect(calls).toEqual([
      { p_class: 'c1', p_learners: ['l1'], p_lesson: 'p2-mcu-01' },
      { p_class: 'c1', p_learner: 'l1', p_lesson: 'p2-mcu-01' },
      { p_class: 'c1', p_learners: null, p_lesson: 'p2-mcu-01' },
      { p_class: 'c1', p_learners: ['l2'], p_lesson: 'p2-care-01' }
    ]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('a teacher sees the class AI view: AI lessons and AI badges, never samples (AI-24)', async ({
    page
  }) => {
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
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
                name: 'Grade 5B',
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
                ? [
                    { learner_id: 'l1', learners: { nickname: 'Thandi R' } },
                    { learner_id: 'l2', learners: { nickname: 'Rocket' } },
                    { learner_id: 'l3', learners: { nickname: 'Sipho' } }
                  ]
                : [{ class_id: 'c1' }]
            )
          );
        case '/db/rest/v1/sheet_records':
          return route.fulfill(
            json([
              record({ id: 'r1', learner_id: 'l1', lesson_id: 'p2-moves-01', sheet_code: 'x' }),
              record({ id: 'r2', learner_id: 'l2', lesson_id: 'p1-crank-01' })
            ])
          );
        case '/db/rest/v1/badge_awards':
          return route.fulfill(
            json([
              {
                id: 'a1',
                learner_id: 'l1',
                badge_id: 'ai-trainer',
                awarded_at: '2026-12-19T09:00:00Z'
              }
            ])
          );
        default:
          return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
      }
    });

    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Grade 5B' }).click();
    await page.locator('summary', { hasText: /^Progress$/ }).click();
    await page.getByLabel('Phase').selectOption('ai');
    const view = page.getByTestId('class-ai');
    await expect(view).toContainText('1 of 3 learners have done an AI lesson.');
    await expect(view).toContainText('AI Trainer: 1');
    await expect(view).toContainText('Fair Tester: 0');
    // Only the AI lesson is in the grid now.
    await expect(
      page.getByRole('columnheader', { name: /Teach a micro:bit your moves/ })
    ).toBeVisible();
    await expect(page.getByRole('columnheader', { name: /crank/i })).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('a parent sees their child’s lessons and what is “Not yet”', async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/db/rest/v1/learners')
        return route.fulfill(
          json([
            {
              id: 'l1',
              nickname: 'Thandi R',
              grade: 4,
              avatar: 'rocket',
              language: 'en',
              created_at: '2026-11-25T05:00:00Z'
            }
          ])
        );
      if (url.pathname === '/db/rest/v1/sheet_records')
        return route.fulfill(json([record({ i_can: [true, false, true] })]));
      if (url.pathname === '/db/rest/v1/badge_awards')
        return route.fulfill(
          json([{ id: 'a9', badge_id: 'i-can', awarded_at: '2026-12-01T10:00:00Z' }])
        );
      return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    });
    await page.goto('/account/');
    await page.locator('summary', { hasText: /^Progress$/ }).click();
    const item = page.locator('li', { hasText: /Not yet: I can/ });
    await expect(item).toBeVisible();
    await expect(item).toContainText('Crank');
    await expect(page.getByRole('list', { name: 'Badges' })).toContainText('I Can!');
    // The child's badge wall (BW-4): dates, and a picture made on this phone with the nickname.
    const wall = page.getByRole('region', { name: 'Badge wall' });
    await expect(wall).toContainText('Earned');
    const picture = page.waitForEvent('download');
    await wall.getByRole('button', { name: 'Save as picture' }).click();
    expect((await picture).suggestedFilename()).toBe('thandi-r-badge-wall.png');
    await expect(wall.getByRole('status')).toContainText('Picture saved');
    // The certificate goes straight to downloads; the page never shows the name (FR-24).
    const asked: unknown[] = [];
    await page.route('**/cert/certificate', (route) => {
      asked.push(route.request().postDataJSON());
      return route.fulfill({
        status: 200,
        contentType: 'application/pdf',
        body: '%PDF-1.7 Thandiwe Radebe'
      });
    });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Certificate (PDF)' }).click();
    expect((await download).suggestedFilename()).toBe('certificate.pdf');
    expect(asked).toEqual([{ award: 'a9', kind: 'certificate' }]);
    expect(await page.content()).not.toContain('Thandiwe');

    // The poster with the certificate name (BW-b2): a PDF from the certificate service.
    const posters: unknown[] = [];
    await page.route('**/cert/badge-poster', (route) => {
      posters.push(route.request().postDataJSON());
      return route.fulfill({
        status: 200,
        contentType: 'application/pdf',
        body: '%PDF-1.7 Badges earned by Thandiwe Radebe'
      });
    });
    const poster = page.waitForEvent('download');
    await wall.getByRole('button', { name: 'Poster with the certificate name (PDF)' }).click();
    expect((await poster).suggestedFilename()).toBe('badge-poster.pdf');
    expect(posters).toEqual([{ awards: ['a9'] }]);
    await expect(page.getByText('Poster saved as a PDF.')).toBeVisible();
    expect(await page.content()).not.toContain('Thandiwe');
  });
});
