// The coach studio's moderation side (LS-4b1, co-hosts and names LS-4c; docs/specs/live-sessions.md §3 Thabo, §7, FR-1,
// FR-3, FR-12 to FR-14, FR-18): schedule a session, then let learners in, allow a mic, answer
// hands and questions, remove and end. The /db/ proxy and the session service on /live/api/ are
// faked; the database checks every rule (packages/db live-sessions, live-questions and
// live-studio tests).
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const S = '11111111-2222-4333-8444-555555555555';
const CLASS = '22222222-3333-4444-8555-666666666666';
const COACH = '33333333-4444-4555-8666-777777777777';
const LEARNER = '44444444-5555-4666-8777-888888888888';
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
});

type Calls = { url: string; body: unknown }[];

async function fake(page: Page, calls: Calls) {
  const state = {
    title: 'Gears help',
    starts_at: new Date(Date.now() + 5 * 60_000).toISOString(),
    duration_minutes: 45,
    audience: 'class',
    locked: false,
    waiting_room: true,
    view_choice: true,
    adaptive: true,
    ended: false,
    is_host: true
  };
  let waiting = true;
  let micOn: string[] = [];
  let invited = false;
  let phones: { id: number; name: string; expires_at: string; claimed: boolean; identity: null }[] =
    [];
  let recording = false;
  await page.route('**/db/rest/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.replace('/db/rest/v1/', '').replace('rpc/', '');
    const body: unknown =
      route.request().method() === 'POST' ? route.request().postDataJSON() : null;
    calls.push({ url: name, body });
    switch (name) {
      case 'live_my_sessions':
        return route.fulfill(
          json([
            {
              id: S,
              title: 'Gears help',
              lesson_ids: [],
              starts_at: state.starts_at,
              duration_minutes: 45,
              my_role: 'coach'
            }
          ])
        );
      case 'classes':
        return route.fulfill(json([{ id: CLASS, name: 'Grade 5A' }]));
      case 'organisations':
        return route.fulfill(json([]));
      case 'live_schedule':
        return route.fulfill(json(S));
      case 'live_studio_state':
        return route.fulfill(json([state]));
      case 'live_people_in':
        return route.fulfill(
          json([
            {
              identity: 'aaaaaaaaaaaaaaaaaa',
              role: 'learner',
              status: waiting ? 'waiting' : 'admitted',
              name: 'Bongi',
              joined_at: '2027-03-02T14:00:00Z'
            },
            {
              identity: 'bbbbbbbbbbbbbbbbbb',
              role: 'observer',
              status: 'admitted',
              name: 'Mrs Dlamini',
              joined_at: '2027-03-02T14:01:00Z'
            }
          ])
        );
      case 'live_hands':
        return route.fulfill(
          json(
            waiting
              ? []
              : [{ identity: 'aaaaaaaaaaaaaaaaaa', name: 'Bongi', up_at: '2027-03-02T14:05:00Z' }]
          )
        );
      case 'live_questions_for':
        return route.fulfill(
          json(
            waiting
              ? []
              : [
                  {
                    id: 7,
                    asker: 'aaaaaaaaaaaaaaaaaa',
                    name: 'Bongi',
                    body: 'Why does the motor stop?',
                    shown: false,
                    answered: false
                  }
                ]
          )
        );
      case 'live_mics':
        return route.fulfill(json(micOn));
      case 'live_recording_notice':
        return route.fulfill(
          json([{ recording, may_record: true, always: false, may_control: true }])
        );
      case 'live_admit':
        waiting = false;
        return route.fulfill(json(1));
      case 'live_control': {
        const action = (body as { p_action: string }).p_action;
        if (action === 'cohost') invited = true;
        else state.locked = action === 'lock';
        return route.fulfill(json('room1'));
      }
      case 'live_cohost_choices':
        return route.fulfill(json([{ user_id: COACH, name: 'Mr Ndlovu', kind: 'staff', invited }]));
      case 'live_cam_new': {
        const name = (body as { p_name: string }).p_name;
        phones = [{ id: 9, name, expires_at: state.starts_at, claimed: false, identity: null }];
        return route.fulfill(json([{ id: 9, code: 'ab'.repeat(32), expires_at: state.starts_at }]));
      }
      case 'live_cams_of':
        return route.fulfill(json(phones));
      case 'live_names_class':
        return route.fulfill(json(CLASS));
      case 'live_class_learners':
        return route.fulfill(json([{ identity: 'aaaaaaaaaaaaaaaaaa', learner_id: LEARNER }]));
      case 'live_report':
        return route.fulfill(json(3));
      case 'live_question_set':
      case 'live_hand_down':
        return route.fulfill(json(null));
      default:
        return route.fulfill({ status: 404, body: '{}' });
    }
  });
  await page.route('**/live/api/**', async (route) => {
    const url = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON() as { on?: boolean; identity?: string };
    calls.push({ url, body });
    if (url === '/live/api/mic') {
      micOn = body.on && body.identity ? [body.identity] : [];
      return route.fulfill(json({ media: true, changed: 1 }));
    }
    if (url === '/live/api/end') state.ended = true;
    if (url === '/live/api/uncohost') invited = false;
    if (url === '/live/api/uncam') phones = [];
    if (url === '/live/api/record') recording = body.on === true;
    if (url === '/live/api/join')
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'live sessions: not on' })
      });
    return route.fulfill(json({ media: true }));
  });
  await page.route('**/cert/show-names', async (route) => {
    calls.push({ url: '/cert/show-names', body: route.request().postDataJSON() });
    return route.fulfill(json({ names: [{ learner: LEARNER, name: 'Bongiwe M.' }] }));
  });
}

test('a teacher schedules a session for a class', async ({ page }) => {
  const calls: Calls = [];
  await fake(page, calls);
  await page.goto('/live/studio/');
  await expect(page.getByRole('link', { name: 'Gears help' })).toBeVisible();
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByText('Give the session a title of 3 to 120 characters.')).toBeVisible();
  await page.getByLabel('Title (for example Grade 5: Go and stop)').fill('Grade 5: Go and stop');
  await page.getByLabel('Lessons (optional)').fill('p2-motor-01');
  await page.getByLabel('Date').fill('2030-03-02');
  await page.getByLabel('Start time').fill('14:30');
  await expect(page.getByLabel('Which class')).toHaveValue(CLASS);
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByText('Session scheduled.', { exact: false })).toBeVisible();
  const sent = calls.find((c) => c.url === 'live_schedule')?.body as Record<string, unknown>;
  expect(sent).toMatchObject({
    p_title: 'Grade 5: Go and stop',
    p_lessons: ['p2-motor-01'],
    p_audience: 'class',
    p_class: CLASS,
    p_org: null,
    p_duration: 45,
    p_max: 30
  });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the coach lets a learner in, allows the mic, shows a question, removes and ends', async ({
  page
}) => {
  const calls: Calls = [];
  await fake(page, calls);
  await page.goto(`/live/studio/?s=${S}`);
  await expect(page.getByRole('heading', { name: 'Gears help' })).toBeVisible();
  await page.getByRole('button', { name: 'Let everyone in' }).click();
  await expect(page.getByText('✋ Bongi')).toBeVisible();
  expect(calls.find((c) => c.url === 'live_admit')?.body).toEqual({
    p_session: S,
    p_identities: null
  });

  await page.getByRole('button', { name: 'Allow mic' }).click();
  await expect(page.getByRole('button', { name: 'Stop mic' })).toBeVisible();
  expect(calls.find((c) => c.url === '/live/api/mic')?.body).toEqual({
    session: S,
    identity: 'aaaaaaaaaaaaaaaaaa',
    on: true
  });

  await page.getByRole('button', { name: 'Show to the group' }).click();
  await expect
    .poll(() => calls.find((c) => c.url === 'live_question_set')?.body)
    .toEqual({ p_session: S, p_question: 7, p_action: 'show' });

  await page.getByRole('button', { name: 'Lock the session' }).click();
  await expect(page.getByRole('button', { name: 'Unlock the session' })).toBeVisible();

  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('button', { name: /Yes, remove/ }).click();
  await expect
    .poll(() => calls.find((c) => c.url === '/live/api/remove')?.body)
    .toEqual({ session: S, identity: 'aaaaaaaaaaaaaaaaaa' });

  await page.getByRole('button', { name: 'End the session' }).click();
  await page.getByRole('button', { name: 'Yes, end it for everyone' }).click();
  await expect(page.getByText('The session has ended.').first()).toBeVisible();
  expect(calls.some((c) => c.url === '/live/api/end')).toBe(true);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the cameras start only through the session service, which can refuse', async ({ page }) => {
  const calls: Calls = [];
  await fake(page, calls);
  await page.goto(`/live/studio/?s=${S}`);
  await expect(page.getByRole('heading', { name: 'Cameras and sound' })).toBeVisible();
  await page.getByRole('button', { name: 'Start cameras' }).click();
  await expect(
    page.getByText("Live sessions aren't switched on for these learners.")
  ).toBeVisible();
  expect(calls.find((c) => c.url === '/live/api/join')?.body).toEqual({ session: S });
  await expect(page.getByRole('button', { name: 'Start cameras' })).toBeVisible();
});

test("the host invites a co-host, and the class's teacher switches names on and off", async ({
  page
}) => {
  const calls: Calls = [];
  await fake(page, calls);
  await page.goto(`/live/studio/?s=${S}`);
  await page.getByRole('button', { name: 'Let everyone in' }).click();
  await expect(page.getByText('✋ Bongi')).toBeVisible();

  await page.getByText('Co-host', { exact: true }).click();
  await page.getByLabel('Invite a co-host').selectOption(COACH);
  await page.getByRole('button', { name: 'Invite', exact: true }).click();
  await expect(page.getByText('Co-host invited.', { exact: false })).toBeVisible();
  expect(calls.find((c) => c.url === 'live_control')?.body).toEqual({
    p_session: S,
    p_action: 'cohost',
    p_user: COACH
  });
  await page.getByRole('button', { name: 'Take back' }).click();
  await expect(page.getByText('No longer a co-host.')).toBeVisible();
  expect(calls.find((c) => c.url === '/live/api/uncohost')?.body).toEqual({
    session: S,
    user: COACH
  });

  const names = page.getByLabel(/Show names/);
  await names.check();
  await expect(page.getByText('✋ Bongiwe M.')).toBeVisible();
  expect(calls.find((c) => c.url === '/cert/show-names')?.body).toEqual({ class: CLASS });
  await names.uncheck();
  await expect(page.getByText('✋ Bongi', { exact: true })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the host adds a phone camera by QR code and removes it (LS-5b)', async ({ page }) => {
  const calls: Calls = [];
  await fake(page, calls);
  await page.goto(`/live/studio/?s=${S}`);
  await page.getByRole('button', { name: 'Add phone camera' }).click();
  await expect(page.getByRole('img', { name: 'QR code to join as Phone 1' })).toBeVisible();
  expect(calls.find((c) => c.url === 'live_cam_new')?.body).toEqual({
    p_session: S,
    p_name: 'Phone 1'
  });
  await expect(page.getByRole('link', { name: 'Or open this link on the phone' })).toHaveAttribute(
    'href',
    /\/live\/cam\/#c=(ab){32}$/
  );
  await expect(page.getByText('Phone 1 · waiting for the scan')).toBeVisible();
  await page.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await expect(page.getByText('Phone camera removed.')).toBeVisible();
  expect(calls.find((c) => c.url === '/live/api/uncam')?.body).toEqual({ session: S, camera: 9 });
  await expect(page.getByRole('img', { name: /QR code/ })).toHaveCount(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the coach reports a problem to the safety team (LS-7c1)', async ({ page }) => {
  const calls: Calls = [];
  await fake(page, calls);
  await page.goto(`/live/studio/?s=${S}`);
  await page.getByRole('button', { name: 'Report a problem' }).click();
  await page.getByLabel('Someone behaved badly').check();
  await page.getByLabel(/What happened/).fill('  Rude words in the questions  ');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('The safety team will look at your report.')).toBeVisible();
  expect(calls.find((c) => c.url === 'live_report')?.body).toEqual({
    p_session: S,
    p_kind: 'behaviour',
    p_body: 'Rude words in the questions'
  });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the coach records the session: the red sign and its line on screen (FR-24, FR-27)', async ({
  page
}) => {
  const calls: Calls = [];
  await fake(page, calls);
  await page.goto(`/live/studio/?s=${S}`);
  await expect(page.getByRole('heading', { name: 'Gears help' })).toBeVisible();
  const line = page.getByText('This session is being recorded. Only the coach is recorded.');
  await expect(line).toHaveCount(0);
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(line).toBeVisible();
  expect(calls.find((c) => c.url === '/live/api/record')?.body).toEqual({ session: S, on: true });
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(line).toHaveCount(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
