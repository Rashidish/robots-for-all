// Live code sharing, the editor's side (LS-6a; docs/specs/live-sessions.md FR-11): the code
// editor offers "Show this program in my live session" only while the coach's studio is open in
// another tab of the same browser, and then hands it the program over a BroadcastChannel, and
// the on-screen micro:bit's display and pins while it runs (LS-6b). The studio's checks and the
// data channel are unit-tested (apps/web/src/live/code.test.ts).
import { expect, openMore, test } from './fixtures';

test('the editor offers to share only while a studio tab is listening, then sends the program', async ({
  page,
  context
}) => {
  await page.goto('/code/');
  await expect(page.locator('.blocklySvg').first()).toBeVisible();
  const share = page.getByLabel('Show this program in my live session');
  await expect(share).toHaveCount(0);

  // A stand-in for the studio tab: says hello, and keeps what the editor sends.
  const studio = await context.newPage();
  await studio.goto('/live/studio/');
  await studio.evaluate(() => {
    const got: unknown[] = [];
    (window as unknown as { got: unknown[] }).got = got;
    const ch = new BroadcastChannel('rfa-live-code');
    ch.onmessage = (e) => got.push(e.data);
    ch.postMessage({ t: 'studio' });
    setInterval(() => ch.postMessage({ t: 'studio' }), 1000);
  });

  // The tick is in More (code editor redesign CE-9).
  await openMore(page);
  await expect(share).toBeVisible();
  await share.check();
  await expect
    .poll(() =>
      studio.evaluate(
        () => (window as unknown as { got: { t: string; program?: { version: number } }[] }).got
      )
    )
    .toContainEqual(
      expect.objectContaining({ t: 'program', program: expect.objectContaining({ version: 1 }) })
    );

  // Run: the display and pins follow (LS-6b), checked the same way by the studio.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Run', exact: true }).first().click();
  await expect
    .poll(() => studio.evaluate(() => (window as unknown as { got: { t: string }[] }).got), {
      timeout: 20_000
    })
    .toContainEqual(
      expect.objectContaining({
        t: 'board',
        display: expect.stringMatching(/^[#.]{5}(\/[#.]{5}){4}$/),
        pins: [0, 0, 0]
      })
    );
});
