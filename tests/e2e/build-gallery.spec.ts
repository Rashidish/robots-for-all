// Remote build challenges, the gallery (submissions SUB-4d4b): the organiser reviews each team's
// build and shows it; anyone sees the reviewed builds with no team name; a parent turns the
// gallery on for their child only while its legal switch is on. /db/ is faked; the database
// checks every rule (packages/db remote-build-gallery tests).
import { expect, test } from './fixtures';

const COMP = '33333333-3333-4333-8333-333333333333';
const ORG = '55555555-5555-4555-8555-555555555555';
const TEAM = '66666666-6666-4666-8666-666666666666';
const PHOTO1 = '77777777-7777-4777-8777-777777777777';
const PHOTO2 = '88888888-8888-4888-8888-888888888888';
const ENTRY = 'a'.repeat(32);
const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

test('the organiser reviews a team’s build and shows it in the gallery', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: { fn: string; body: unknown }[] = [];
  let shown = false;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    if (url.pathname.startsWith('/db/rest/v1/rpc/'))
      calls.push({ fn, body: route.request().postDataJSON() });
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: ORG,
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-01-01'
            }
          }
        ]);
      case '/db/rest/v1/rpc/my_competitions':
        return reply([
          {
            id: COMP,
            organisation_id: ORG,
            class_id: null,
            name: 'Cardboard Build Cup',
            description: 'Build a moving animal.',
            format: 'build_remote',
            world_id: null,
            brackets: ['4-6'],
            opens_at: '2026-11-01T08:00:00Z',
            closes_at: '2026-12-01T17:00:00Z',
            team_min: 1,
            team_max: 3,
            max_attempts: 1,
            entry: 'own',
            visibility: 'public',
            status: 'open',
            invite_code: 'BCDFGHJK',
            needs_check: false,
            hidden_reason: null,
            maze_number: null
          }
        ]);
      case '/db/rest/v1/rpc/competition_gallery_state':
        return reply([{ gallery_on: true, public_challenge: true, legal_on: true, closed: true }]);
      case '/db/rest/v1/rpc/competition_gallery_queue':
        return reply([
          {
            team_id: TEAM,
            team: 'Bolts',
            consent: true,
            photos: [
              { id: PHOTO1, key: `sub/${ENTRY}/${PHOTO1}` },
              { id: PHOTO2, key: `sub/${ENTRY}/${PHOTO2}` }
            ],
            notes: ['We used straws for the legs.'],
            reviewed: shown,
            shown,
            photo_items: shown ? [PHOTO2] : [],
            show_notes: shown,
            removed: false
          }
        ]);
      case '/db/rest/v1/rpc/review_gallery_entry':
        shown = true;
        return reply(null);
      default:
        return reply([]);
    }
  });
  await page.route('**/files/links', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        links: {
          [`sub/${ENTRY}/${PHOTO1}`]: '/files/get/p1',
          [`sub/${ENTRY}/${PHOTO2}`]: '/files/get/p2'
        }
      })
    })
  );
  await page.route('**/files/get/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
  );
  await page.goto('/competitions/');
  const review = page.getByTestId('gallery-review');
  await expect(review.getByRole('heading', { name: 'Gallery of builds' })).toBeVisible();
  await expect(review.getByLabel('Show a gallery of the builds')).toBeChecked();
  await review.getByText('Review the builds (1)').click();
  const team = review.getByTestId('gallery-team');
  await expect(team.getByText('Not reviewed yet')).toBeVisible();
  await expect(team.getByRole('img', { name: "A photo of the team's build 2" })).toBeVisible();
  const show = team.getByRole('button', { name: 'Show in the gallery' });
  await expect(show).toBeDisabled();
  await team.getByLabel('Photo 2').check();
  await team.getByLabel("Show the team's notes too").check();
  await expect(show).toBeDisabled();
  await team.getByLabel(/I checked: nothing in the photos or notes I chose/).check();
  await show.click();
  await expect(team.getByText('In the gallery', { exact: true })).toBeVisible();
  expect(calls.find((c) => c.fn === 'review_gallery_entry')?.body).toEqual({
    p_id: COMP,
    p_team: TEAM,
    p_show: true,
    p_photos: [PHOTO2],
    p_notes: true,
    p_checked: true
  });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('anyone sees the reviewed builds, with no team name', async ({ page }) => {
  const photos: string[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/competitions_list')
      return reply([
        {
          id: COMP,
          official: false,
          name: 'Cardboard Build Cup',
          description: null,
          format: 'build_remote',
          world_id: null,
          brackets: ['4-6'],
          opens_at: '2026-11-01T08:00:00Z',
          closes_at: '2026-12-01T17:00:00Z',
          team_min: 1,
          team_max: 3,
          entry: 'own',
          visibility: 'public',
          organiser: 'Sizwe Primary',
          province: 'Gauteng',
          state: 'closed',
          groups: 1
        }
      ]);
    if (url.pathname === '/db/rest/v1/rpc/competition_gallery_public')
      return reply([{ entry: ENTRY, photos: [PHOTO2], notes: ['We used straws for the legs.'] }]);
    return reply(url.pathname.includes('/rpc/') ? null : []);
  });
  await page.route('**/files/gallery/**', (route) => {
    photos.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
  });
  await page.goto('/competitions/');
  await page.getByRole('button', { name: 'Gallery', exact: true }).click();
  const gallery = page.getByTestId('build-gallery');
  await expect(gallery.getByRole('heading', { name: 'Build 1' })).toBeVisible();
  await expect(gallery.getByRole('img', { name: 'Build 1, Photo 1' })).toBeVisible();
  await expect(gallery.getByText('We used straws for the legs.')).toBeVisible();
  expect(photos).toEqual([`/files/gallery/${ENTRY}/${PHOTO2}`]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a parent turns galleries on and off, only while the switch is on', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: unknown[] = [];
  let on = false;
  let switchOn = false;
  const json = (body: unknown) => ({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body)
  });
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/learners':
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
      case '/db/rest/v1/rpc/legal_switch_on':
        return route.fulfill(
          json(
            (route.request().postDataJSON() as { p_key: string }).p_key ===
              'remote_build_gallery' && switchOn
          )
        );
      case '/db/rest/v1/rpc/my_children_build_gallery':
        return route.fulfill(json([{ learner_id: 'l1', gallery_on: on }]));
      case '/db/rest/v1/rpc/set_build_gallery_consent': {
        const body = route.request().postDataJSON() as { p_on: boolean };
        calls.push(body);
        on = body.p_on;
        return route.fulfill(json(null));
      }
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  await page.goto('/account/');
  await expect(page.getByText('Thandi R').first()).toBeVisible();
  await expect(page.getByTestId('gallery-control')).toHaveCount(0);

  switchOn = true;
  await page.reload();
  await page.locator('summary', { hasText: 'Galleries of builds' }).click();
  await expect(page.getByText('Galleries of builds: off')).toBeVisible();
  await expect(page.getByTestId('gallery-control')).toContainText(
    "never shows your child's name, nickname, team or school"
  );
  const turnOn = page.getByRole('button', { name: 'Turn galleries on' });
  await expect(turnOn).toBeDisabled();
  await page.getByLabel(/I allow photos and notes of my child's team builds/).check();
  await turnOn.click();
  await expect(page.getByText('Galleries of builds: on')).toBeVisible();
  await page.getByRole('button', { name: 'Turn galleries off' }).click();
  await expect(page.getByText('Galleries of builds: off')).toBeVisible();
  expect(calls).toEqual([
    { p_learner: 'l1', p_on: true, p_notice: '1.0' },
    { p_learner: 'l1', p_on: false, p_notice: null }
  ]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
