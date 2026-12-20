// Event builder EV-58 (EV-k3d; migration 0299): an event's post-event impact report. Signed out,
// anyone who can see the event reads the published report (small groups of people withheld); the
// organiser sees today's figures, saves a story and publishes. The database checks every change
// (packages/db event-impact tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '88888888-8888-4888-8888-888888888888';
const FIGURES = {
  teams: 12,
  teams_arrived: 11,
  participants: 38,
  female: 17,
  male: 21,
  schools: 6,
  categories: 2,
  people_at_door: null,
  tickets: null,
  staff: 9,
  shift_hours: 31.5,
  sessions: 0,
  stands: 0,
  awards: 8,
  feedback_answers: 14,
  feedback_stars: 4.3,
  min_group: 10
};

function mock(page: Page, organiser: boolean, published: boolean) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const reply =
      fn === 'event_impact_public'
        ? published
          ? {
              id: ID,
              name: 'Robot Day',
              story: 'Thirty-eight learners built robots from cardboard.',
              figures: { ...FIGURES, female: null, male: null, participants: null },
              published_at: '2027-03-08T10:00:00Z'
            }
          : null
        : fn === 'event_impact'
          ? organiser
            ? {
                id: ID,
                name: 'Robot Day',
                on: true,
                figures: FIGURES,
                story: null,
                published_at: published ? '2027-03-08T10:00:00Z' : null,
                published: null
              }
            : null
          : null;
    await route.fulfill({ json: reply });
  });
  return calls;
}

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

test('anyone reads the published report, small groups withheld', async ({ page }) => {
  mock(page, false, true);
  await page.goto(`/competitions/impact/?c=${ID}`);
  const report = page.getByTestId('imp-published');
  await expect(report).toContainText('Thirty-eight learners built robots from cardboard.');
  await expect(report).toContainText('Published on 8 March 2027');
  await expect(report.getByRole('definition').first()).toHaveText('12');
  await expect(report).toContainText(/Volunteer hours\s*31\.5/);
  await expect(report).toContainText(/Learners who took part\s*Too few to show/);
  await expect(report).not.toContainText('Girls and women');
  await expect(report).not.toContainText('Exhibition stands');
  await expect(page.getByTestId('imp-today')).toHaveCount(0);
  await check(page);
});

test('the organiser sees today’s figures, saves a story and publishes', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls = mock(page, true, false);
  await page.goto(`/competitions/impact/?c=${ID}`);
  const today = page.getByTestId('imp-today');
  await expect(today).toContainText(/Girls and women\s*17/);
  await expect(today).toContainText(/Average stars\s*4\.3/);
  await check(page);

  await page.getByLabel(/A few words about the event/).fill('A great day.');
  await expect(page.getByText('Letters left: 988')).toBeVisible();
  await page.getByRole('button', { name: 'Save the story' }).click();
  await expect(page.getByRole('status')).toHaveText('Story saved.');
  expect(calls.find((c) => c.fn === 'save_impact_story')?.body).toEqual({
    p_comp: ID,
    p_story: 'A great day.'
  });
  await page.getByRole('button', { name: 'Publish the report' }).click();
  expect(calls.find((c) => c.fn === 'publish_event_impact')?.body).toEqual({
    p_comp: ID,
    p_on: true
  });
});
