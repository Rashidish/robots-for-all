// Competitions CPT-4e (docs/specs/competitions.md CP-29, CP-30): the judge app's micro:bit timing
// gate panel on a timed run: the timing program opens in the code editor, the setup page is
// linked, and a browser without WebUSB says to use the stopwatch. The serial lines it reads are
// unit-tested (apps/web/src/competitions/timing.test.ts); a real gate is a people check (B113).
import { expect, test, openMore } from './fixtures';

const ID = '44444444-4444-4444-8444-444444444444';
const event = {
  id: ID,
  name: 'Gate Race',
  format: 'robot_timed',
  opens_at: '2026-01-01T08:00:00Z',
  closes_at: '2099-01-01T17:00:00Z',
  two_judges: false,
  head: true,
  teams: [{ id: 'team-1', name: 'Bolts', class: 'Grade 7A', members: null }]
};

for (const usb of [true, false]) {
  test(`timing gate panel ${usb ? 'with' : 'without'} WebUSB`, async ({ page }) => {
    await page.addInitScript((withUsb) => {
      localStorage.setItem(
        'rfa-session',
        JSON.stringify({
          accessToken: 'a1',
          refreshToken: 'r1',
          expiresAt: 4102444800,
          userId: 'u1'
        })
      );
      if (!withUsb) Object.defineProperty(Navigator.prototype, 'usb', { get: () => undefined });
    }, usb);
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/db/rest/v1/rpc/judge_competition')
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([event])
        });
      return route.fulfill({ status: 404, body: '{}' });
    });
    await page.goto(`/competitions/judge/?c=${ID}`);
    await page.getByText('micro:bit timing gate').click();
    const program = page.getByRole('link', { name: 'Open the timing program (both gates)' });
    // The lesson's starter link names its lesson (&from=, code editor redesign CE-3).
    await expect(program).toHaveAttribute(
      'href',
      /^\/code\/#open=[A-Za-z0-9_-]+&from=p2-timer-01$/
    );
    await expect(page.getByRole('link', { name: 'How to set up the timing gate' })).toHaveAttribute(
      'href',
      '/electronics/timing-gate/'
    );
    if (usb)
      await expect(page.getByRole('button', { name: 'Connect the finish gate' })).toBeVisible();
    else await expect(page.getByText("This browser can't connect to a micro:bit")).toBeVisible();
  });
}

test('the timing program opens both gates in the code editor', async ({ page }) => {
  await page.route('**/db/**', (route) =>
    new URL(route.request().url()).pathname === '/db/rest/v1/rpc/judge_competition'
      ? route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([event])
        })
      : route.fulfill({ status: 404, body: '{}' })
  );
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await page.getByText('micro:bit timing gate').click();
  await page.getByRole('link', { name: 'Open the timing program (both gates)' }).click();
  const python = page.getByRole('textbox', { name: 'Your MicroPython program' });
  await expect(python).toHaveValue(/START gate \(micro:bit 1\)/, { timeout: 20_000 });
  await (await openMore(page)).getByRole('button', { name: 'micro:bit 2' }).first().click();
  await expect(python).toHaveValue(/FINISH gate \(micro:bit 2\)/);
});
