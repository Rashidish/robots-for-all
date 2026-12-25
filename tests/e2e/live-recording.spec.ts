// Live session recording on the learner's page (LS-REC3; live sessions spec §4b, FR-24, FR-27):
// the join screen says the session may be recorded before anyone joins, and once it is recorded
// the waiting room shows the red sign and the fixed line, read out by screen readers. A class
// teacher watching sees Stop recording. The /db/ proxy and the session service are faked; the
// database checks every rule (packages/db live-recording tests).
import { expect, test } from './fixtures';

const S = '11111111-2222-4333-8444-555555555555';

test('the join screen and the waiting room say the session is recorded, only the coach', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  let recording = false;
  const records: unknown[] = [];
  await page.route('**/db/rest/v1/rpc/live_my_sessions', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: S,
          title: 'Gears help',
          lesson_ids: [],
          starts_at: new Date(Date.now() + 5 * 60_000).toISOString(),
          duration_minutes: 30,
          my_role: 'observer'
        }
      ])
    })
  );
  await page.route('**/db/rest/v1/rpc/live_recording_notice', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ recording, may_record: true, always: false, may_control: true }])
    })
  );
  await page.route('**/db/rest/v1/rpc/live_record', (route) => {
    records.push(route.request().postDataJSON());
    recording = false;
    return route.fulfill({ status: 200, contentType: 'application/json', body: 'false' });
  });
  await page.route('**/live/api/join', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'waiting', role: 'observer' })
    })
  );
  await page.goto(`/live/?s=${S}`);
  await expect(page.getByRole('status').getByText(/This session may be recorded/)).toBeVisible();
  // Recording starts before they join: the next screen says so.
  recording = true;
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(
    page
      .getByRole('status')
      .getByText('This session is being recorded. Only the coach is recorded.')
  ).toBeVisible();
  await page.getByRole('button', { name: 'Stop recording' }).click();
  expect(records[0]).toEqual({ p_session: S, p_on: false });
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
