// Session recordings (LS-REC4b1; docs/specs/live-sessions.md §4b, FR-28, FR-32): a teacher sees
// the organisation's recordings and replays one, the audio-and-screen version first, with the
// timeline that never names a learner. The /db/ proxy and the session service are faked; the
// database checks every rule (packages/db live-recording-replay tests).
import { expect, test } from './fixtures';

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});
const REC = '99999999-2222-4333-8444-555555555555';

test('a teacher replays a recording, audio and screen first, with its timeline', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const asked: unknown[] = [];
  await page.route('**/db/rest/v1/rpc/live_recordings_list', (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill(
      json([
        {
          id: REC,
          title: 'Gears help',
          organisation_id: 'o1',
          started_at: '2026-12-20T10:00:00Z',
          stopped_at: '2026-12-20T10:45:00Z',
          status: 'ready',
          always: false,
          delete_after: '2027-12-20T10:45:00Z'
        }
      ])
    );
  });
  await page.route('**/live/api/replay', (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill(
      json({
        files: [
          { version: 'audio_screen', source: 'audio_screen', url: '/live/api/replay/a.b' },
          { version: 'full', source: 'camera', url: '/live/api/replay/c.d' }
        ],
        timeline: [
          { at_ms: 5000, kind: 'code', body: null, program: { name: 'Go forward' } },
          { at_ms: 65000, kind: 'question', body: null, program: null },
          { at_ms: 70000, kind: 'question_shown', body: 'Why does the gear slip?', program: null }
        ]
      })
    );
  });
  await page.route('**/live/api/replay/*', (route) => route.fulfill({ status: 404 }));
  await page.goto('/live/recordings/');
  await expect(page.getByText('Gears help')).toBeVisible();
  await page.getByRole('button', { name: 'Replay' }).click();
  await expect(page.getByText('Playing: Audio and screen (less data)')).toBeVisible();
  await expect(page.locator('video')).toHaveAttribute('src', '/live/api/replay/a.b');
  await expect(page.getByText('A learner asked…')).toBeVisible();
  await expect(page.getByText('Why does the gear slip?')).toBeVisible();
  await page.getByRole('button', { name: "Coach's camera" }).click();
  await expect(page.locator('video')).toHaveAttribute('src', '/live/api/replay/c.d');
  expect(asked).toEqual([{ p_use: 'organisation' }, { recording: REC, use: 'organisation' }]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('without a sign-in the page says who it is for', async ({ page }) => {
  await page.goto('/live/recordings/');
  await expect(
    page.getByText("Sign in as a teacher or coach to see your organisation's recordings.")
  ).toBeVisible();
});
