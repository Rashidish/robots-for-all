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
        winners: [
          {
            category: 'junior',
            place: 1,
            place_name: 'Winner',
            award: null,
            team: 'Rhinos',
            members: '',
            guest: true,
            guest_team: 'e3e3e3e3-0000-4000-8000-000000000001',
            shared: [1]
          }
        ],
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
  // Guest winners' names (EV-f part 3c): the certificate service opens them; only seat 1 may go
  // to the outside body.
  await page.route('**/cert/guest-names', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        names: [
          { team: 'e3e3e3e3-0000-4000-8000-000000000001', seat: 1, name: 'Ana Dube' },
          { team: 'e3e3e3e3-0000-4000-8000-000000000001', seat: 2, name: 'Sipho Nkosi' }
        ],
        coaches: []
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
  const winners = page.locator('section', { hasText: 'Winners' });
  await expect(winners).toContainText('Ana Dube, Names not shared: 1');
  await expect(page.getByText('Sipho Nkosi')).toHaveCount(0);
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
