// Competitions CPT-4 (docs/specs/competitions.md CP-7): a judge times a run at a venue without
// internet; the score is kept on the phone and sent when the connection returns. The /db/ proxy
// is faked here; the database checks every rule (packages/db real-robot tests).
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const event = {
  id: ID,
  name: 'Robot Race',
  format: 'robot_timed',
  opens_at: '2026-01-01T08:00:00Z',
  closes_at: '2099-01-01T17:00:00Z',
  two_judges: false,
  head: true,
  teams: [{ id: 'team-1', name: 'Bolts', class: 'Grade 5A', members: ['Zee', 'Amo'] }]
};

test('a judge scores a timed run offline; it is sent when back online', async ({ page }) => {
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
    if (url.pathname === '/db/rest/v1/rpc/save_judge_scores') {
      sent.push(route.request().postDataJSON());
      return reply(1);
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Robot Race' })).toBeVisible();

  offline = true;
  await page.getByLabel('Team').selectOption({ label: 'Bolts (Grade 5A: Zee, Amo)' });
  await page.getByLabel('Or type the time', { exact: false }).fill('42.5');
  await page.getByRole('button', { name: 'One penalty more' }).click();
  await expect(page.getByText('0:47.50')).toBeVisible();
  await page.getByRole('button', { name: 'Save the score' }).click();
  await expect(page.getByRole('heading', { name: 'Waiting to send: 1' })).toBeVisible();
  await expect(page.getByText('not sent yet')).toBeVisible();
  expect(sent).toEqual([]);

  offline = false;
  await page.getByRole('button', { name: 'Send now' }).click();
  await expect(page.getByRole('heading', { name: 'Waiting to send: 0' })).toBeVisible();
  expect(sent).toEqual([
    {
      p_scores: [
        expect.objectContaining({
          competition: ID,
          team: 'team-1',
          run: 1,
          time_ms: 42500,
          penalties: 1,
          did_not_finish: false
        })
      ]
    }
  ]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the event pack prints the safety rules, course tiles and judge sheets', async ({ page }) => {
  await page.goto('/competitions/pack/');
  await expect(page.getByText('Battery robots only', { exact: false })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Wiggle tile' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Judge sheet: showcase' })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
