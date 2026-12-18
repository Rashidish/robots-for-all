// Orientation videos (board-care spec OV-1 to OV-6): the picture-and-text guides stay the
// default; until a video is reviewed and published, the lab, the code editor and Board care show
// no video and fetch none. The player itself is checked by a person once RaF Marketing's videos
// arrive (test plan B418).
import { expect, test } from './fixtures';

for (const path of ['/electronics/lab/', '/code/', '/lessons/p2-care-01/']) {
  test(`no video is offered or fetched before one is published (${path})`, async ({ page }) => {
    const media: string[] = [];
    page.on('request', (r) => {
      if (/\.(webm|mp4|vtt)$/.test(new URL(r.url()).pathname)) media.push(r.url());
    });
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByTestId('video-guide')).toHaveCount(0);
    expect(media).toEqual([]);
  });
}
