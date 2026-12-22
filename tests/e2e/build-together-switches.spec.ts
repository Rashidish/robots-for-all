// Build together switches and the teacher's view (build together spec BT-5, BT-A3a): a teacher sees
// the class's open rooms and switches Build together off for the class; a school's admin switches it
// off for the school; a parent switches it off for their child.
import { expect, type Page, test } from './fixtures';

async function signedIn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
}

type Call = { fn: string; body: unknown };

test('a teacher sees the class’s open rooms and switches Build together off', async ({ page }) => {
  await signedIn(page);
  const calls: Call[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    switch (url.pathname) {
      case '/db/rest/v1/adults':
        return reply([{ display_name: 'Mrs Dlamini' }]);
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: 'o1',
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-11-25',
              build_together_off: false
            }
          }
        ]);
      case '/db/rest/v1/classes':
        return reply(
          url.searchParams.get('select') === 'build_together_off'
            ? [{ build_together_off: false }]
            : [
                {
                  id: 'c1',
                  organisation_id: 'o1',
                  name: 'Grade 4B',
                  grade_band: '3-4',
                  language: 'en',
                  class_code: 'BCDFGH',
                  enrol_token: 'f'.repeat(32)
                }
              ]
        );
      case '/db/rest/v1/rpc/class_rooms':
        return reply([
          {
            room: 'r1',
            circle_kind: 'class',
            circle_id: 'c1',
            opened_by: 'Thandi',
            opened_at: new Date(Date.now() - 12 * 60_000).toISOString()
          },
          {
            room: 'r2',
            circle_kind: 'team',
            circle_id: 't1',
            opened_by: 'Sipho',
            opened_at: new Date().toISOString()
          }
        ]);
      case '/db/rest/v1/rpc/build_together_on':
        return reply(true);
      case '/db/rest/v1/rpc/class_build_together':
        return reply({ on: true, family: false });
      default:
        return reply(rpc ? null : []);
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 4B' }).click();
  await page.locator('details.class-rooms summary').click();
  const panel = page.locator('details.class-rooms');
  await expect(panel.getByText('Thandi')).toBeVisible();
  await expect(panel.getByText('12 min')).toBeVisible();
  await expect(panel.getByText('Team room:')).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Join a room in the code editor' })).toHaveAttribute(
    'href',
    '/code/?together'
  );
  expect(calls).toContainEqual({ fn: 'class_rooms', body: { p_class: 'c1' } });

  const classOn = panel.getByLabel('Build together is on for this class');
  await expect(classOn).toBeChecked();
  // Permission first (BT-D1): the teacher is told every class starts off.
  await expect(panel.getByText(/Build together starts off for every class/)).toBeVisible();
  await classOn.uncheck();
  await expect(panel.getByText(/Open rooms close within a minute/)).toBeVisible();
  await expect(panel.getByText('Thandi')).toHaveCount(0);
  expect(calls).toContainEqual({
    fn: 'set_build_together_off',
    body: { p_kind: 'class', p_id: 'c1', p_off: true }
  });

  // The school's admin switches it off for every class and the staff.
  const orgOn = page.getByLabel("Build together for this school or club's classes");
  await expect(orgOn).toBeChecked();
  await orgOn.uncheck();
  await expect
    .poll(() => calls.at(-1))
    .toEqual({
      fn: 'set_build_together_off',
      body: { p_kind: 'organisation', p_id: 'o1', p_off: true }
    });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('a teacher turns voice for children on and off per room, only while the switch is on (BT-C3b)', async ({
  page
}) => {
  await signedIn(page);
  const calls: Call[] = [];
  let switchOn = false;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    switch (url.pathname) {
      case '/db/rest/v1/adults':
        return reply([{ display_name: 'Mrs Dlamini' }]);
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'teacher',
            organisations: {
              id: 'o1',
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-11-25',
              build_together_off: false
            }
          }
        ]);
      case '/db/rest/v1/classes':
        return reply(
          url.searchParams.get('select') === 'build_together_off'
            ? [{ build_together_off: false }]
            : [
                {
                  id: 'c1',
                  organisation_id: 'o1',
                  name: 'Grade 4B',
                  grade_band: '3-4',
                  language: 'en',
                  class_code: 'BCDFGH',
                  enrol_token: 'f'.repeat(32)
                }
              ]
        );
      case '/db/rest/v1/rpc/class_rooms':
        return reply([
          {
            room: 'r1',
            circle_kind: 'class',
            circle_id: 'c1',
            opened_by: 'Thandi',
            opened_at: new Date().toISOString()
          },
          {
            room: 'r2',
            circle_kind: 'team',
            circle_id: 't1',
            opened_by: 'Sipho',
            opened_at: new Date().toISOString()
          }
        ]);
      case '/db/rest/v1/rpc/build_together_on':
        return reply(true);
      case '/db/rest/v1/rpc/class_build_together':
        return reply({ on: true, family: false });
      case '/db/rest/v1/rpc/legal_switch_on':
        return reply(
          (route.request().postDataJSON() as { p_key: string }).p_key === 'children_voice' &&
            switchOn
        );
      case '/db/rest/v1/rpc/class_room_voice':
        return reply([
          { room: 'r1', voice_children_on: false, voice_minutes: 0 },
          { room: 'r2', voice_children_on: true, voice_minutes: 4 }
        ]);
      default:
        return reply(rpc ? null : []);
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 4B' }).click();
  await page.locator('details.class-rooms summary').click();
  const panel = page.locator('details.class-rooms');
  await expect(panel.getByText('Thandi')).toBeVisible();
  await expect(panel.getByTestId('room-voice')).toHaveCount(0);

  switchOn = true;
  await page.reload();
  await page.locator('summary', { hasText: 'Grade 4B' }).click();
  await page.locator('details.class-rooms summary').click();
  const voices = panel.getByTestId('room-voice');
  await expect(voices).toHaveCount(2);
  await expect(voices.nth(0).getByRole('checkbox')).not.toBeChecked();
  await expect(voices.nth(1).getByRole('checkbox')).toBeChecked();
  await voices.nth(0).getByRole('checkbox').check();
  await expect(panel.getByText('Voice is on for children in this room.')).toBeVisible();
  expect(calls).toContainEqual({ fn: 'set_room_voice', body: { p_room: 'r1', p_on: true } });
  await voices.nth(1).getByRole('checkbox').uncheck();
  await expect(panel.getByText('Voice is off for children in this room.')).toBeVisible();
  expect(calls).toContainEqual({ fn: 'set_room_voice', body: { p_room: 'r2', p_on: false } });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('a parent switches Build together off for their child', async ({ page }) => {
  await signedIn(page);
  const calls: Call[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    switch (url.pathname) {
      case '/db/rest/v1/learners':
        return reply([
          {
            id: 'l1',
            nickname: 'Thandi R',
            grade: 4,
            avatar: 'rocket',
            language: 'en',
            created_at: '2026-11-25T05:00:00Z',
            build_together_off: false
          }
        ]);
      case '/db/rest/v1/rpc/my_children_classes':
        return reply([
          {
            learner_id: 'l1',
            class_id: 'c1',
            class_name: 'Grade 4B',
            organisation_name: 'Sizwe Primary'
          }
        ]);
      default:
        return url.pathname.startsWith('/db/rest/v1/')
          ? reply(rpc ? null : [])
          : route.fulfill({ status: 404, body: '{}' });
    }
  });

  await page.goto('/account/');
  await expect(page.getByRole('heading', { name: 'Your children' })).toBeVisible();
  const control = page.locator('details', {
    has: page.locator('summary', { hasText: /^\s*Build together:/ })
  });
  await expect(control.locator('summary')).toContainText('Build together: on');
  await control.locator('summary').click();
  await control.getByLabel('Let my child build together').uncheck();
  await expect(page.getByText('Build together is off for your child.')).toBeVisible();
  await expect(control.locator('summary')).toContainText('Build together: off');
  expect(calls).toContainEqual({
    fn: 'set_build_together_off',
    body: { p_kind: 'learner', p_id: 'l1', p_off: true }
  });
});
