// Junior stories voices (spec docs/specs/junior-stories.md §5, step 4) on a 360 px phone: only
// signed-in learners with their parent's tick, or adults, can record; only the cartoon voice is kept.
import { expect, test } from './fixtures';

// Chromium's fake microphone plays a tone; no real voice is ever used in tests.
test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    ...(process.env['PW_CHROMIUM'] ? { executablePath: process.env['PW_CHROMIUM'] } : {})
  }
});

test.describe('Junior stories voices (step 4)', () => {
  test('free play gets ready-made sounds only; nothing is recorded', async ({ page }) => {
    await page.goto('/code/junior/stories/');
    await page.getByRole('button', { name: 'Make your own' }).click();
    await page.getByRole('button', { name: 'Add a character' }).click();
    await page.getByRole('button', { name: 'Dog' }).click();
    await expect(page.getByText('Ask your grown-up to switch this on.')).toBeVisible();
    await page.getByRole('button', { name: 'Record a line' }).click();
    await expect(page.getByRole('status')).toHaveText(/^Ask your grown-up/);
    await expect(page.getByRole('group', { name: 'Choose a voice' })).toHaveCount(0);
  });

  test('a signed-in adult records a line, tries voices and keeps only the cartoon voice', async ({
    page
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        'rfa-session',
        JSON.stringify({
          accessToken: 'a1',
          refreshToken: 'r1',
          expiresAt: 4102444800,
          userId: 'u1'
        })
      )
    );
    await page.goto('/code/junior/stories/');
    await page.getByRole('button', { name: 'Make your own' }).click();
    for (const who of ['Robot', 'Dog']) {
      await page.getByRole('button', { name: 'Add a character' }).click();
      await page.getByRole('button', { name: who, exact: true }).click();
    }
    // The dog records first and keeps the Mouse voice.
    await page.getByRole('button', { name: 'Record a line' }).click();
    await page.getByRole('button', { name: 'Recording. Tap to stop.' }).click();
    const voices = page.getByRole('group', { name: 'Choose a voice' });
    await expect(voices.getByRole('button')).toHaveCount(6);
    await expect(page.getByRole('button', { name: 'Keep this voice' })).toBeDisabled();
    await voices.getByRole('button', { name: 'Mouse voice' }).click();
    await page.getByRole('button', { name: 'Keep this voice' }).click();
    await expect(page.getByRole('status')).toHaveText(/^Kept\./);
    await expect(page.getByRole('button', { name: 'Record a line: Mouse voice' })).toBeVisible();

    // The robot can't take the Mouse voice too.
    await page
      .getByRole('group', { name: 'Characters' })
      .getByRole('button', { name: 'Robot' })
      .click();
    await page.getByRole('button', { name: 'Record a line' }).click();
    await page.getByRole('button', { name: 'Recording. Tap to stop.' }).click();
    await expect(voices.getByRole('button', { name: 'Mouse voice' })).toBeDisabled();
    await page.getByRole('button', { name: "Don't keep it" }).click();

    // Only the cartoon voice is stored, as a small WAV, for this adult; never uploaded.
    const stored = await page.evaluate(
      () =>
        new Promise<{ owner: string; voice: string; bytes: number }[]>((resolve) => {
          const req = indexedDB.open('rfa-story-voices', 1);
          req.onsuccess = () => {
            const all = req.result.transaction('lines').objectStore('lines').getAll();
            all.onsuccess = () =>
              resolve(
                (all.result as { owner: string; voice: string; wav: ArrayBuffer }[]).map((l) => ({
                  owner: l.owner,
                  voice: l.voice,
                  bytes: l.wav.byteLength
                }))
              );
          };
        })
    );
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ owner: 'adult', voice: 'mouse' });
    expect(stored[0]?.bytes).toBeLessThan(44 + 2 * 16000 * 10);
  });
});
