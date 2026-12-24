// Event builder EV-88 (EV-SF-b2): a judge scores an exhibition's projects with the rubric in the
// judge app in a hall without internet; the scores wait on the phone and are sent to score_stand
// when the connection returns. The /db/ proxy is faked; the database checks every rule
// (packages/db event-project-rubric tests).
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const ID = '88888888-8888-4888-8888-888888888888';
const event = {
  id: ID,
  name: 'School Science Fair',
  format: 'robot_showcase',
  opens_at: '2026-01-01T08:00:00Z',
  closes_at: '2099-01-01T17:00:00Z',
  two_judges: false,
  head: false,
  teams: []
};
const stand = (id: string, name: string, place: string) => ({
  id,
  name,
  place,
  about: null,
  team_id: null,
  team: null,
  mark: null,
  judges: null,
  votes: null,
  band: null,
  my_scores: null
});
const exhibition = {
  id: ID,
  name: 'School Science Fair',
  on: true,
  can_edit: false,
  can_judge: true,
  can_moderate: false,
  voting_open: false,
  published: false,
  bands_on: false,
  bands: [],
  bands_only: false,
  rubric_on: true,
  rubric_mode: 'average',
  locked: false,
  criteria: [
    { id: 'c1', name: 'Method', max_points: 10, weight: 75 },
    { id: 'c2', name: 'Poster', max_points: 20, weight: 25 }
  ],
  stands: [stand('s1', 'Solar oven', 'Hall A'), stand('s2', 'Water filter', 'Hall B')],
  teams: []
};

test('a judge scores a project offline; it is sent when back online', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  let offline = false;
  const sent: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    if (offline) return route.abort('internetdisconnected');
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/judge_competition') return reply([event]);
    if (url.pathname === '/db/rest/v1/rpc/exhibition') return reply(exhibition);
    if (url.pathname === '/db/rest/v1/rpc/score_stand') {
      sent.push(route.request().postDataJSON());
      return reply(null);
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Projects to judge' })).toBeVisible();

  offline = true;
  await page.getByRole('button', { name: /Water filter/ }).click();
  await page.getByLabel('Method (0–10)').fill('8');
  await page.getByLabel('Poster (0–20)').fill('15');
  await expect(page.getByText('23 / 30')).toBeVisible();
  await page.getByRole('button', { name: "Save this project's scores" }).click();
  await expect(page.getByRole('heading', { name: 'Waiting to send: 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Water filter.*not sent yet/ })).toBeVisible();
  expect(sent).toEqual([]);

  // A reload with no connection keeps the projects and the waiting score.
  await page.reload();
  await expect(
    page.getByText('No connection: these are the projects kept on this phone.')
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Water filter.*not sent yet/ })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);

  offline = false;
  await page.getByRole('button', { name: 'Send now' }).click();
  await expect(page.getByRole('button', { name: /Water filter.*scored/ })).toBeVisible();
  expect(sent).toEqual([{ p_stand: 's2', p_scores: { c1: 8, c2: 15 } }]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a judge sees which documents a project brought (EV-SF-c1)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const withDocs = {
    ...exhibition,
    docs_on: true,
    documents: [
      { id: 'd1', kind: 'journal', name: null, where_needed: false },
      { id: 'd2', kind: 'abstract', name: null, where_needed: false },
      { id: 'd3', kind: 'ethics', name: null, where_needed: true }
    ],
    stands: [
      {
        ...stand('s1', 'Solar oven', 'Hall A'),
        docs: { d1: 'present', d2: 'missing', d3: 'not_needed' }
      }
    ]
  };
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/judge_competition') return reply([event]);
    if (url.pathname === '/db/rest/v1/rpc/exhibition') return reply(withDocs);
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await page.getByRole('button', { name: /Solar oven/ }).click();
  await expect(page.getByTestId('pj-docs')).toHaveText(
    'Documents: 1 / 2 · Missing: Abstract (at most 250 words)'
  );
});
