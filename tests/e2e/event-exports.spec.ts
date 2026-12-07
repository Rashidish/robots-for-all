// Event builder EV-27: the organiser opens the event's exports, sees the post-event report under
// the outside body's headings (a small count held back), the lists and the participation counts,
// and downloads a file as CSV. The /db/ proxy is faked; the database decides who may export and
// what is withheld (packages/db event-exports tests).
import { expect, test } from './fixtures';

const COMP = '33333333-3333-4333-8333-333333333333';

test('the organiser downloads the exports and prints the post-event report', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/rest/v1/rpc/competition_event_exports', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        files: ['team_list', 'winners', 'participation'],
        min_group: 10,
        name: 'Coastal Final',
        team_list: [
          {
            team: '=Bolts',
            category: '4-6',
            school: 'Sunrise Primary',
            class: 'Grade 5A',
            members: 3,
            nicknames: 'Ant, Bee, Cat',
            arrived: 'here',
            inspection: 'passed'
          }
        ],
        results: null,
        winners: [],
        judging_panel: null,
        participation: {
          teams: 14,
          participants: 52,
          female: null,
          male: null,
          by_category: [{ category: '4-6', participants: 52, female: null, male: null }]
        },
        report: [
          { heading: 'Number of teams', fill: 'teams', value: 14 },
          { heading: 'Girls taking part', fill: 'female', value: null }
        ]
      })
    })
  );
  await page.goto(`/competitions/exports/?c=${COMP}`);
  await expect(page.getByRole('heading', { name: 'Coastal Final' })).toBeVisible();
  const report = page.locator('section', { hasText: 'Post-event report' });
  await expect(report).toContainText('Number of teams');
  await expect(report).toContainText('14');
  await expect(report).toContainText('fewer than 10');
  await expect(page.getByRole('heading', { name: 'Winners' })).toBeVisible();
  await expect(page.getByText('Nothing yet.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV: Registered teams' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('team-list.csv');
  const text = await (await file.createReadStream()).toArray();
  const csv = Buffer.concat(text as Buffer[]).toString('utf8');
  expect(csv.split('\r\n')[0]).toBe(
    'team,category,school,class,guest,members,nicknames,arrived,inspection'
  );
  expect(csv).toContain("'=Bolts");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('someone who is not the organiser is told so', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/rest/v1/rpc/competition_event_exports', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ message: "only the event's organiser exports its records" })
    })
  );
  await page.goto(`/competitions/exports/?c=${COMP}`);
  await expect(page.getByRole('alert')).toHaveText(
    "only the event's organiser exports its records"
  );
});
