import { expect, test } from '@playwright/test';

// The Foundation console (foundations FO-a2): an admin sets up an authenticator app, then adds a
// centre, makes a class in it, invites a facilitator by link and is told a light colour can't be
// read on white. The database is faked; migration 0161's tests cover its rules.
const UUID = '0b5c1f7e-1111-4222-8333-944455556666';
const token = (aal: string) => `h.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.s`;

test('a foundation admin signs in with an authenticator app and sets up a centre', async ({
  page
}) => {
  let aal = 'aal1';
  const centres: { id: string; name: string; province: string | null; area: string | null }[] = [];
  const classes: { id: string; name: string; grade_band: string; centre_id: string }[] = [];
  const calls: { path: string; body: unknown }[] = [];
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal1'));
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const body = route.request().postData() ? route.request().postDataJSON() : null;
    calls.push({ path: url.pathname, body });
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([
          {
            id: 'f1',
            name: 'Ubuntu Robotics Trust',
            role: 'admin',
            verified: true,
            mfa_needed: aal !== 'aal2',
            centres: centres.length,
            classes: classes.length,
            staff: 1
          }
        ]);
      case '/db/auth/v1/user':
        return reply({ factors: [] });
      case '/db/auth/v1/factors':
        return reply({
          id: UUID,
          totp: {
            qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"/>',
            secret: 'JBSWY3DP'
          }
        });
      case `/db/auth/v1/factors/${UUID}/challenge`:
        return reply({ id: 'c1' });
      case `/db/auth/v1/factors/${UUID}/verify`:
        aal = 'aal2';
        return reply({
          access_token: token('aal2'),
          refresh_token: 'r2',
          expires_in: 3600,
          user: { id: 'u1' }
        });
      case '/db/rest/v1/foundation_centres':
        return reply(centres);
      case '/db/rest/v1/classes':
        return reply(classes);
      case '/db/rest/v1/rpc/organisation_staff_list':
        return reply([{ user_id: 'u1', display_name: 'Ms Dlamini', role: 'admin' }]);
      case '/db/rest/v1/rpc/foundation_audit':
        return reply(
          centres.length
            ? [
                {
                  at: '2026-12-11T09:00:00Z',
                  action: 'foundation.centre_saved',
                  by_name: 'Ms Dlamini'
                }
              ]
            : []
        );
      case '/db/rest/v1/rpc/foundation_brand':
        return reply([]);
      case '/db/rest/v1/rpc/save_foundation_centre':
        centres.push({ id: 'c1', name: 'Soweto Centre', province: 'Gauteng', area: 'township' });
        return reply('c1');
      case '/db/rest/v1/rpc/create_centre_class':
        classes.push({ id: 'k1', name: 'Saturday robots', grade_band: '5-6', centre_id: 'c1' });
        return reply('k1');
      case '/db/rest/v1/rpc/create_staff_invitation':
        return reply('a'.repeat(64));
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  await expect(
    page.getByRole('heading', { name: 'Sign in with an authenticator app' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Set up my authenticator app' }).click();
  await expect(page.getByAltText('QR code for your authenticator app')).toBeVisible();
  await expect(page.getByText('JBSWY3DP')).toBeVisible();
  await page.getByLabel('6-digit code').fill('123 456');
  await page.getByRole('button', { name: 'Check the code' }).click();
  await expect(page.getByRole('heading', { name: 'Centres' })).toBeVisible();
  expect(calls.find((c) => c.path.endsWith('/verify'))?.body).toEqual({
    challenge_id: 'c1',
    code: '123456'
  });

  await page.getByLabel('Centre name').fill('Soweto Centre');
  await page.getByLabel('Province').first().selectOption('Gauteng');
  await page.getByLabel('Area').selectOption('township');
  await page.getByRole('button', { name: 'Save the centre' }).click();
  await expect(page.getByRole('heading', { name: 'Soweto Centre' })).toBeVisible();
  expect(calls.find((c) => c.path.endsWith('/save_foundation_centre'))?.body).toMatchObject({
    p_org: 'f1',
    p_name: 'Soweto Centre',
    p_province: 'Gauteng',
    p_area: 'township'
  });
  await expect(page.getByText('Centre saved · Ms Dlamini')).toBeVisible();

  await page.getByLabel('New class name').fill('Saturday robots');
  await page.getByLabel('Grades', { exact: true }).selectOption('5-6');
  await page.getByRole('button', { name: 'Make the class' }).click();
  await expect(page.getByText('Saturday robots (5-6)')).toBeVisible();

  await page.getByLabel('Invite someone as').selectOption('facilitator');
  await page.getByRole('button', { name: 'Make an invitation link' }).click();
  await expect(page.getByText(`/account/#invite=${'a'.repeat(64)}`)).toBeVisible();

  await page.getByLabel('Main colour (like #005f73)').fill('#ffd166');
  await expect(
    page.getByText('That colour is too light to read on white.', { exact: false })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save the branding' })).toBeDisabled();
  await page.getByLabel('Main colour (like #005f73)').fill('#005f73');
  await expect(page.getByRole('button', { name: 'Save the branding' })).toBeEnabled();
  // Fits a 360 px phone: no sideways scrolling, even with the long invitation link.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

// Programmes (FO-b1): the admin puts lessons in order with a term and a note, sees CAPS coverage
// and a lesson that is no longer available, and gives the programme to a centre.
test('a foundation admin builds a programme and gives it to a centre', async ({ page }) => {
  let items = [
    { lesson_id: 'j-robot-01', slot: 1, note: null },
    { lesson_id: 'p1-retired-01', slot: null, note: null }
  ];
  const assigned: unknown[] = [];
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const body: unknown = route.request().postData() ? route.request().postDataJSON() : null;
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([
          {
            id: 'f1',
            name: 'Ubuntu Robotics Trust',
            role: 'admin',
            verified: true,
            mfa_needed: false,
            centres: 1,
            classes: 0,
            staff: 1
          }
        ]);
      case '/db/rest/v1/foundation_centres':
        return reply([{ id: 'c1', name: 'Soweto Centre', province: 'Gauteng', area: null }]);
      case '/db/rest/v1/foundation_programmes':
        return reply([
          { id: 'p1', name: 'Little robots', grade_band: 'R-2', pacing: 'terms', length: 4 }
        ]);
      case '/db/rest/v1/foundation_programme_lessons':
        return reply(items);
      case '/db/rest/v1/foundation_programme_assignments':
        return reply(
          assigned.length ? [{ id: 'a1', programme_id: 'p1', centre_id: 'c1', class_id: null }] : []
        );
      case '/db/rest/v1/rpc/set_programme_lessons':
        items = (body as { p_items: typeof items }).p_items;
        return reply(null);
      case '/db/rest/v1/rpc/assign_programme':
        assigned.push(body);
        return reply(null);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  await page.getByRole('button', { name: 'Little robots' }).click();
  await expect(page.getByRole('link', { name: 'What is a robot?' })).toBeVisible();
  await expect(page.getByText('No longer available', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Lessons no longer available');

  // Take the retired lesson out, add another, plan it for Term 2 with a note.
  await page.getByRole('button', { name: 'Take out' }).nth(1).click();
  await page.getByLabel('Add a lesson').selectOption({ label: 'Robots that help us' });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('When').nth(1).selectOption({ label: 'Term 2' });
  await page.getByLabel('Note for facilitators').nth(1).fill('Use the picture cards.');
  await page.getByRole('button', { name: 'Move Robots that help us up' }).click();
  await page.getByRole('button', { name: 'Save the lessons' }).click();
  await expect.poll(() => items.map((i) => i.lesson_id)).toEqual(['j-helpers-01', 'j-robot-01']);
  expect(items[0]).toEqual({ lesson_id: 'j-helpers-01', slot: 2, note: 'Use the picture cards.' });

  // CAPS coverage for Grades R–2 from the lessons' codes.
  await page.getByText(/CAPS coverage: \d+ of \d+ topics/).click();
  await expect(page.getByText('Taught by this programme')).toBeVisible();

  await page.getByLabel('Give it to a centre or a class').selectOption({
    label: 'Every class at Soweto Centre'
  });
  await page.getByRole('button', { name: 'Give the programme' }).click();
  await expect.poll(() => assigned).toEqual([{ p_programme: 'p1', p_centre: 'c1', p_class: null }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

// Foundations FO-c2: a content editor writes a lesson, checked by the lesson store as they go,
// previews it, and a content checker signs it off. The lesson store and database are faked;
// their own tests cover the checks and the rules.
const signedIn = (role: string) => ({
  id: 'f1',
  name: 'Ubuntu Robotics Trust',
  role,
  verified: true,
  mfa_needed: false,
  centres: 1,
  classes: 0,
  staff: 3
});

test('a content editor writes a lesson and a checker publishes it', async ({ page }) => {
  let role = 'content_editor';
  let stored: Record<string, unknown>[] = [];
  const saved: Record<string, unknown>[] = [];
  const signed: unknown[] = [];
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const body: unknown = route.request().postData() ? route.request().postDataJSON() : null;
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([signedIn(role)]);
      case '/db/rest/v1/foundation_licences':
        return reply([
          {
            private_lessons: true,
            ai_drafting: false,
            release_mode: 'ring_fenced',
            release_after_months: null,
            starts_on: '2026-01-01',
            ends_on: null
          }
        ]);
      case '/db/rest/v1/foundation_lessons':
        return reply(stored);
      case '/db/rest/v1/rpc/sign_off_foundation_lesson':
        signed.push(body);
        return reply(null);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });
  await page.route('**/lesson-store/**', async (route) => {
    if (route.request().url().includes('/lesson-store/pictures/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const front = body['front'] as Record<string, unknown>;
    const steps = String(body['body']).match(/^## /gm)?.length ?? 0;
    if (!front['history'] || steps < 5) {
      return route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ problems: ['history: Required'] })
      });
    }
    if (route.request().url().endsWith('/save')) {
      saved.push(body);
      stored = [
        {
          id: 'f-abcdef1234',
          title: front['title'],
          status: 'draft',
          front,
          body: body['body'],
          checked_hash: 'a'.repeat(64),
          ai_generated: false
        }
      ];
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'f-abcdef1234', hash: 'a'.repeat(64) })
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ problems: [], hash: 'a'.repeat(64) })
    });
  });

  await page.goto('/foundation/');
  await page.getByRole('button', { name: 'Write a new lesson' }).click();
  await page.getByLabel('Title').fill('Wind-up turtle');
  await page.getByLabel(/^Grades/).fill('4, 5');
  await page.getByLabel(/^What you need/).fill('2 x cardboard A4 | cereal-box card');
  await page.getByLabel(/^Safety notes/).fill('An adult makes the holes.');
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByRole('alert')).toContainText('history: Required');

  await page.getByLabel(/^One fact from history/).fill('Clockwork toys were wound with a key.');
  const text = page.getByLabel('Lesson text');
  await text.fill(
    '## Predict\nWhat will the **turtle** do?\n\n## Run\nWind it.\n\n## Investigate\nWhy?\n\n## Modify\nChange it.\n\n## Make\nMake one.\n<script>alert(1)</script>'
  );
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByText('The checks pass.')).toBeVisible();

  // The preview: the phone page with the foundation's label, never the lesson's own HTML.
  const preview = page.locator('.preview');
  await expect(preview).toContainText('By Ubuntu Robotics Trust. Not reviewed by Robots For All.');
  await expect(preview).toContainText('2 × cardboard A4 (cereal-box card)');
  await expect(preview.locator('strong')).toHaveText('turtle');
  await expect(preview).toContainText('<script>alert(1)</script>');
  await page.getByRole('button', { name: 'Slides' }).click();
  await expect(page.getByText('1 of 5')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.slide h2')).toHaveText('Run');

  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText(/Saved as a draft/)).toBeVisible();
  // Saved once, the lesson takes pictures, made safe on this device first.
  await expect(page.getByRole('heading', { name: 'Pictures' })).toBeVisible();
  await expect(page.getByLabel('Add a picture')).toBeVisible();
  // …and translations, once saved.
  await expect(page.getByRole('heading', { name: 'Translations' })).toBeVisible();
  expect(saved[0]).toMatchObject({ org: 'f1', lesson: null });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // A checker reads it and signs off exactly what was checked.
  role = 'content_checker';
  await page.reload();
  await page.getByRole('button', { name: 'Wind-up turtle' }).click();
  await expect(page.getByLabel('Title')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign off and publish to members' }).click();
  await expect(page.getByText('Published to your members.')).toBeVisible();
  expect(signed).toEqual([{ p_lesson: 'f-abcdef1234', p_hash: 'a'.repeat(64) }]);
});

// Foundations FO-d2: a lesson Robots For All took down, and a member's problem report, as the
// foundation's admin sees them. The database is faked; its own tests cover the rules.
test('a foundation admin sees a takedown with its reason and closes a problem report', async ({
  page
}) => {
  let closed = '';
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/lesson-store/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([signedIn('admin')]);
      case '/db/rest/v1/foundation_licences':
        return reply([
          {
            private_lessons: true,
            ai_drafting: false,
            release_mode: 'ring_fenced',
            release_after_months: null,
            starts_on: '2026-01-01',
            ends_on: null
          }
        ]);
      case '/db/rest/v1/foundation_lessons':
        return reply([
          {
            id: 'f-abcdefghij',
            title: 'Wind-up turtle',
            status: 'draft',
            front: { title: 'Wind-up turtle', phase: 1, grades: [4], duration_minutes: 45 },
            body: '## Predict\nWhat will it do?',
            checked_hash: 'a'.repeat(64),
            ai_generated: false,
            taken_down_reason: 'Step 3 uses a 9 V battery.'
          }
        ]);
      case '/db/rest/v1/rpc/foundation_lesson_reports_for_admin':
        return reply(
          closed
            ? []
            : [
                {
                  id: 'r1',
                  lesson_id: 'f-abcdefghij',
                  title: 'Wind-up turtle',
                  reason: 'unsafe',
                  note: null,
                  by_learner: true,
                  created_at: '2026-12-11T10:00:00Z',
                  closed_at: null
                }
              ]
        );
      case '/db/rest/v1/rpc/close_foundation_lesson_report':
        closed = route.request().postData() ?? '';
        return reply(null);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  await expect(page.getByText('Taken down', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Wind-up turtle' }).click();
  await expect(page.getByRole('alert')).toContainText('Step 3 uses a 9 V battery.');
  // Nobody signs it off again until Robots For All lets it back.
  await expect(page.getByRole('button', { name: /sign/i })).toHaveCount(0);

  const reports = page.getByRole('region', { name: 'Problem reports' });
  await expect(reports.getByText('Something is unsafe')).toBeVisible();
  await expect(reports.getByText(/From a learner/)).toBeVisible();
  await reports.getByRole('button', { name: 'Close this report' }).click();
  await expect.poll(() => closed).toContain('r1');
  await expect(reports.getByText('No open reports.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

// Foundations FO-e2: the admin asks to release a published lesson early (after the warning that
// released lessons can be kept by anyone), and sees that the licence ends soon.
test('a foundation admin asks to release a lesson early and is told the licence ends soon', async ({
  page
}) => {
  let asked = '';
  const ends = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/lesson-store/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([signedIn('admin')]);
      case '/db/rest/v1/foundation_licences':
        return reply([
          {
            private_lessons: true,
            ai_drafting: false,
            release_mode: 'ring_fenced',
            release_after_months: null,
            starts_on: '2026-01-01',
            ends_on: ends
          }
        ]);
      case '/db/rest/v1/foundation_lessons':
        return reply([
          {
            id: 'f-abcdefghij',
            title: 'Wind-up turtle',
            status: 'published',
            front: { title: 'Wind-up turtle', phase: 1, grades: [4], duration_minutes: 45 },
            body: '## Predict\nWhat will it do?',
            checked_hash: 'a'.repeat(64),
            ai_generated: false,
            taken_down_reason: null
          }
        ]);
      case '/db/rest/v1/rpc/foundation_lesson_release_state':
        return reply([
          {
            id: 'f-abcdefghij',
            due_at: null,
            release_override: asked ? 'early' : null,
            override_state: asked ? 'asked' : null,
            released_at: null
          }
        ]);
      case '/db/rest/v1/rpc/ask_foundation_lesson_override':
        asked = route.request().postData() ?? '';
        return reply(null);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  await expect(page.getByText(/Your licence ends in 10 days/)).toBeVisible();
  await page.getByRole('button', { name: 'Wind-up turtle' }).click();
  page.once('dialog', (d) => {
    expect(d.message()).toContain('Anyone can then print them');
    void d.accept();
  });
  await page.getByRole('button', { name: 'Ask to release it early' }).click();
  await expect.poll(() => asked).toContain('"p_kind":"early"');
  await expect(page.getByText(/You asked to release this lesson early/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Withdraw the request' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a content editor asks for an AI draft and starts a lesson from it', async ({ page }) => {
  let asked = '';
  let saved = '';
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/lesson-store/**', async (route) => {
    if (route.request().url().endsWith('/save')) saved = route.request().postData() ?? '';
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ problems: ['history: Required'] })
    });
  });
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([signedIn('content_editor')]);
      case '/db/rest/v1/foundation_licences':
        return reply([
          {
            private_lessons: true,
            ai_drafting: true,
            release_mode: 'ring_fenced',
            release_after_months: null,
            starts_on: '2026-01-01',
            ends_on: null
          }
        ]);
      case '/db/rest/v1/rpc/foundation_drafting_usage':
        return reply([{ day_cap: 5, month_cap: 60, today: 1, month: 4, month_cents: 120 }]);
      case '/db/rest/v1/rpc/ask_foundation_draft':
        asked = route.request().postData() ?? '';
        return reply('77777777-7777-4777-8777-777777777777');
      case '/db/rest/v1/rpc/my_foundation_drafts':
        return reply([
          {
            id: '66666666-6666-4666-8666-666666666666',
            phase: 1,
            grades: [4, 5],
            topic: 'A crank that lifts a bucket',
            status: 'done',
            failure: null,
            created_at: '2026-12-11T08:00:00Z',
            draft: {
              front: {
                title: 'Bucket-lifting crank',
                phase: 1,
                grades: [4, 5],
                duration_minutes: 45,
                safety: { adult_help: true, notes: ['An adult cuts the card.'] }
              },
              body: '## Predict\n\nWhat will the cup do?\n'
            }
          },
          {
            id: '88888888-8888-4888-8888-888888888888',
            phase: 1,
            grades: [4],
            topic: 'A lever catapult',
            status: 'failed',
            failure: 'unsafe',
            created_at: '2026-12-11T07:00:00Z',
            draft: null
          }
        ]);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  await expect(page.getByRole('heading', { name: 'Draft a lesson with AI' })).toBeVisible();
  await expect(page.getByText(/1 of 5 today, 4 of 60 this month/)).toBeVisible();
  await expect(page.getByText(/accountable for every lesson it publishes/)).toBeVisible();
  // Cost is for the admin.
  await expect(page.getByText(/Cost this month/)).toHaveCount(0);
  await expect(page.getByText(/broke a safety rule/)).toBeVisible();
  await page.getByLabel('Grades (for example 4, 5)').fill('4, 5');
  await page.getByLabel(/^Topic/).fill('A crank that lifts a bucket');
  await page.getByRole('button', { name: 'Ask for a draft' }).click();
  await expect.poll(() => asked).toContain('"p_grades":[4,5]');
  await page.getByRole('button', { name: 'Use this draft' }).click();
  await expect(page.getByRole('heading', { name: 'Bucket-lifting crank', level: 3 })).toBeVisible();
  await expect(page.getByText(/Written with AI/)).toBeVisible();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect.poll(() => saved).toContain('"ai_generated":true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a foundation admin runs its impact report and saves it as CSV', async ({ page }) => {
  let asked = '';
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/lesson-store/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([signedIn('admin')]);
      case '/db/rest/v1/rpc/foundation_impact_cells':
        asked = route.request().postData() ?? '';
        return reply([
          { cell: { gender: 'female' }, value: 42, suppressed: false },
          { cell: { gender: 'male' }, value: null, suppressed: true }
        ]);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  const report = page.getByRole('region', { name: 'Impact report' });
  await expect(report).toBeVisible();
  await report.getByLabel('What to count').selectOption('badges_awarded');
  await report.getByLabel('Split by').selectOption('gender');
  await report.getByRole('button', { name: 'Show the report' }).click();
  await expect.poll(() => asked).toContain('"p_splits":["gender"]');
  const table = report.getByRole('table');
  await expect(table.getByRole('row', { name: /Female 42/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Male Fewer than 10/ })).toBeVisible();
  const download = page.waitForEvent('download');
  await report.getByRole('button', { name: 'Save as CSV' }).click();
  expect((await download).suggestedFilename()).toMatch(/^impact-badges_awarded-.*\.csv$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a foundation admin sees where its members are, then on the map (IR-7b2b2b2)', async ({
  page
}) => {
  const fetched: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/_astro/zaplaces.')) fetched.push(r.url());
  });
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/lesson-store/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([signedIn('admin')]);
      case '/db/rest/v1/rpc/foundation_place_cells':
        return reply([
          {
            cell: { region: 'Western Cape', city: 'Cape Town', suburb: 'Khayelitsha' },
            value: 14,
            suppressed: false
          },
          { cell: { region: null, city: null, suburb: 'other' }, value: null, suppressed: true }
        ]);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  const places = page.getByRole('region', { name: 'Where your members are' });
  await places.getByRole('button', { name: 'Show where they are' }).click();
  await expect(
    places.getByRole('row', { name: /Khayelitsha Cape Town Western Cape 14/ })
  ).toBeVisible();
  await expect(places.getByRole('row', { name: /Other suburbs .* Fewer than 10/ })).toBeVisible();
  // The places table is fetched only when the map opens.
  expect(fetched).toEqual([]);
  await places.getByRole('button', { name: 'Show on the map' }).click();
  const map = places.getByRole('img', { name: /dot for each suburb/ });
  await expect(map).toBeVisible();
  await expect(map.locator('path')).toHaveCount(9);
  await expect(map.locator('circle')).toHaveCount(1);
  await expect(
    places.getByRole('listitem').filter({ hasText: 'Khayelitsha, Cape Town, Western Cape: 14' })
  ).toBeVisible();
  await expect(places.getByText(/GeoNames/)).toBeVisible();
  expect(fetched.length).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a foundation admin runs a performance report for one centre', async ({ page }) => {
  let asked = '';
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/lesson-store/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([signedIn('admin')]);
      case '/db/rest/v1/foundation_centres':
        return reply([{ id: '22222222-2222-4222-8222-222222222222', name: 'Soweto Centre' }]);
      case '/db/rest/v1/rpc/foundation_performance':
        asked = route.request().postData() ?? '';
        return reply({
          totals: { classes: 2, learners: 24, active: null },
          centres: [{ centre: 'Soweto Centre', classes: 2, learners: 24, active: null }],
          programmes: [
            {
              programme: 'Term robots',
              class: 'Saturday robots',
              planned: 8,
              learners: 14,
              done_pct: 38
            },
            {
              programme: 'Term robots',
              class: 'Small group',
              planned: 8,
              learners: null,
              done_pct: null
            }
          ],
          learning: { improved: 0, badges: 12, certificates: 3 },
          facilitators: { facilitators: 2, classes_run: 2, lessons_taught: 9 },
          own_lessons: {
            published: 1,
            lessons_used: 1,
            times_done: 15,
            problems_reported: 0,
            taken_down: 0
          },
          ai_drafting: { drafts: 2, cost_cents: 150 },
          paper: { on_paper: 0, on_screen: 0 },
          kits: { requested: 3, received: 1 },
          whole_foundation: false
        });
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  const report = page.getByRole('region', { name: 'Performance report' });
  await report.getByLabel('Centre').selectOption('Soweto Centre');
  await report.getByRole('button', { name: 'Show the report' }).click();
  await expect.poll(() => asked).toContain('"p_centre":"22222222-2222-4222-8222-222222222222"');
  await expect(report.getByText('Learners enrolled').first()).toBeVisible();
  await expect(report.getByRole('row', { name: /Saturday robots 8 38%/ })).toBeVisible();
  await expect(
    report.getByRole('row', { name: /Small group 8 Fewer than 10 learners/ })
  ).toBeVisible();
  await expect(report.getByText(/counted for the whole foundation only/)).toBeVisible();
  const download = page.waitForEvent('download');
  await report.getByRole('button', { name: 'Save as CSV' }).click();
  expect((await download).suggestedFilename()).toMatch(/^performance-.*\.csv$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a foundation admin opens a monthly report and saves it as a PDF', async ({ page }) => {
  let read = '';
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/lesson-store/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([signedIn('admin')]);
      case '/db/rest/v1/rpc/my_foundation_monthly_reports':
        return reply([
          {
            id: '44444444-4444-4444-8444-444444444444',
            month: '2026-11-01',
            made_at: '2026-12-01T04:00:00Z',
            new: true,
            report: {
              totals: { classes: 2, learners: 24, active: null },
              centres: [{ centre: 'Soweto Centre', classes: 2, learners: 24, active: null }],
              programmes: [],
              learning: { improved: 11, badges: 12, certificates: 3 },
              facilitators: { facilitators: 2, classes_run: 2, lessons_taught: 9 },
              own_lessons: {
                published: 1,
                lessons_used: 1,
                times_done: 15,
                problems_reported: 0,
                taken_down: 0
              },
              ai_drafting: { drafts: 2, cost_cents: 150 },
              paper: { on_paper: 30, on_screen: 40 },
              kits: { requested: 3, received: 1 },
              whole_foundation: true
            }
          }
        ]);
      case '/db/rest/v1/rpc/read_foundation_monthly_report':
        read = route.request().postData() ?? '';
        return reply(null);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  const monthly = page.getByRole('region', { name: 'Monthly reports' });
  const open = monthly.getByRole('button', { name: /2026-11/ });
  await expect(open).toContainText('New');
  await open.click();
  await expect.poll(() => read).toContain('44444444-4444-4444-8444-444444444444');
  await expect(open).not.toContainText('New');
  await expect(monthly.getByText('Learners enrolled')).toBeVisible();
  const download = page.waitForEvent('download');
  await monthly.getByRole('button', { name: 'Save as PDF' }).click();
  expect((await download).suggestedFilename()).toBe('monthly-report-2026-11.pdf');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a foundation admin sees who is responsible for its data and exports everything', async ({
  page
}) => {
  let recorded = '';
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/lesson-store/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    const select = url.searchParams.get('select') ?? '';
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([signedIn('admin')]);
      case '/db/rest/v1/foundation_licences':
        return reply(
          select.includes('dpa_version')
            ? [
                {
                  dpa_signed_on: '2026-10-01',
                  dpa_version: 'DPA 1',
                  responsible_party: 'foundation'
                }
              ]
            : []
        );
      case '/db/rest/v1/foundation_lessons':
        return reply(
          select.includes('front')
            ? [
                {
                  id: 'f-abc1234567',
                  title: 'Crank fan',
                  status: 'published',
                  front: { title: 'Crank fan', phase: 1, grades: [4] },
                  body: '## Predict\n\nWhat will it do?',
                  ai_generated: false
                }
              ]
            : []
        );
      case '/db/rest/v1/foundation_programmes':
        return reply([
          {
            id: '33333333-3333-4333-8333-333333333333',
            name: 'Term robots',
            grade_band: '3-4',
            pacing: 'terms',
            length: 1
          }
        ]);
      case '/db/rest/v1/rpc/record_foundation_export':
        recorded = route.request().postData() ?? '';
        return reply(null);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  const section = page.getByRole('region', { name: 'Export and data' });
  await expect(section.getByText(/DPA 1, signed 2026-10-01/)).toBeVisible();
  await expect(section.getByText(/is the responsible party/)).toBeVisible();
  const download = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Export everything' }).click();
  expect((await download).suggestedFilename()).toMatch(
    /^foundation-export-\d{4}-\d{2}-\d{2}\.zip$/
  );
  expect(recorded).toContain('"p_lessons":1');
  expect(recorded).toContain('"p_programmes":1');
  await expect(section.getByRole('status')).toContainText('1 lessons, 1 programmes');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a foundation admin sees the competitions and events its licence allows', async ({ page }) => {
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token('aal2'));
  await page.route('**/lesson-store/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    const select = url.searchParams.get('select') ?? '';
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([signedIn('admin')]);
      case '/db/rest/v1/foundation_licences':
        return reply(
          select.includes('events') ? [{ competitions: true, events: 'members_only' }] : []
        );
      case '/db/rest/v1/rpc/foundation_event_levels':
        return reply({
          highest: 'members_only',
          events: [{ id: 'e1', name: 'Centre League Day', level: 'members_only' }]
        });
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  const section = page.getByRole('region', { name: 'Competitions and events' });
  await expect(section.getByText(/centre against centre/)).toBeVisible();
  await expect(section.getByText(/for your own centres and classes\.$/)).toBeVisible();
  await expect(section.getByTestId('event-levels')).toContainText(
    'Centre League Day: members only'
  );
  await expect(
    section.getByRole('link', { name: 'Set up a competition or event' })
  ).toHaveAttribute('href', '/competitions/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
