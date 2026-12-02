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

  test('one voice at a time on a slow phone: a slow line load and a slow speech engine (S-10 a–e)', async ({
    page
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as {
        rfaVoiceLog: unknown[];
        rfaFakeSpeech: { from: number; to: number }[];
      };
      w.rfaVoiceLog = [];
      // A slow phone's speech engine: it says "end" after 100 ms but really talks for 1.5 s, and
      // keeps talking for 200 ms after cancel.
      w.rfaFakeSpeech = [];
      let now: { from: number; to: number } | null = null;
      const speaking = () => now !== null && performance.now() < now.to;
      const fake = {
        get speaking() {
          return speaking();
        },
        get pending() {
          return false;
        },
        speak(u: SpeechSynthesisUtterance) {
          now = { from: performance.now(), to: performance.now() + 1500 };
          w.rfaFakeSpeech.push(now);
          setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 100);
        },
        cancel() {
          if (now && speaking()) now.to = Math.min(now.to, performance.now() + 200);
        },
        getVoices: () => []
      };
      Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
      // A slow phone reads a kept line from storage slowly.
      const get = IDBObjectStore.prototype.get;
      const success = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess');
      IDBObjectStore.prototype.get = function (this: IDBObjectStore, ...a: [IDBValidKey]) {
        const req = get.apply(this, a);
        Object.defineProperty(req, 'onsuccess', {
          configurable: true,
          set(fn: (e: Event) => void) {
            success?.set?.call(req, (e: Event) => setTimeout(() => fn.call(req, e), 800));
          },
          get: () => success?.get?.call(req)
        });
        return req;
      };
      localStorage.setItem(
        'rfa-session',
        JSON.stringify({
          accessToken: 'a1',
          refreshToken: 'r1',
          expiresAt: 4102444800,
          userId: 'u1'
        })
      );
    });
    await page.goto('/code/junior/stories/');
    await page.getByRole('button', { name: 'Make your own' }).click();
    await page.getByRole('button', { name: 'Add a character' }).click();
    await page.getByRole('button', { name: 'Dog', exact: true }).click();
    await page.getByRole('button', { name: 'Record a line' }).click();
    await page.getByRole('button', { name: 'Recording. Tap to stop.' }).click();
    await page
      .getByRole('group', { name: 'Choose a voice' })
      .getByRole('button', { name: 'Mouse voice' })
      .click();
    await page.getByRole('button', { name: 'Keep this voice' }).click();
    await expect(page.getByRole('status')).toHaveText(/^Kept\./);
    const cards = page.getByRole('group', { name: 'Blocks' });
    await cards.getByRole('button', { name: 'Speak', exact: true }).click();

    type E = { who: 'helper' | 'character'; at: 'start' | 'sound' | 'end'; t: number };
    const read = () =>
      page.evaluate(() => {
        const w = window as unknown as {
          rfaVoiceLog: E[];
          rfaFakeSpeech: { from: number; to: number }[];
        };
        return { log: w.rfaVoiceLog.slice(), speech: w.rfaFakeSpeech.map((x) => ({ ...x })) };
      });
    // Let the last helper message ("Speak") finish, then start from a clean log.
    await expect
      .poll(async () => page.evaluate(() => speechSynthesis.speaking), { timeout: 5000 })
      .toBe(false);
    const playedAt = await page.evaluate(() => {
      (window as unknown as { rfaVoiceLog: unknown[] }).rfaVoiceLog.length = 0;
      return performance.now();
    });
    await page.getByRole('button', { name: 'Play the story' }).click();
    // (a) "Playing" is shown, not spoken.
    await expect(page.getByRole('status')).toHaveText('Here comes the story.');
    await expect(page.getByRole('status')).toHaveText('The end!', { timeout: 15_000 });
    await expect
      .poll(
        async () => (await read()).log.filter((e) => e.who === 'helper' && e.at === 'start').length,
        {
          timeout: 15_000
        }
      )
      .toBe(1);
    const { log, speech } = await read();
    // (b), (c): the dog's turn starts before its slow line loads; nothing else talks over it.
    let helper = 0;
    let character = 0;
    for (const e of log) {
      if (e.at === 'sound') continue;
      if (e.who === 'helper') helper += e.at === 'start' ? 1 : -1;
      else character += e.at === 'start' ? 1 : -1;
      expect(helper > 0 && character > 0, 'a helper and a character sounded at once').toBe(false);
    }
    // (a): the only helper message after ▶ is the one at the end.
    const helperStarts = log.filter((e) => e.who === 'helper' && e.at === 'start');
    const characterEnds = log.filter((e) => e.who === 'character' && e.at === 'end');
    expect(characterEnds.length).toBeGreaterThan(0);
    const lastCharacterEnd = Math.max(...characterEnds.map((e) => e.t));
    expect((helperStarts[0]?.t ?? 0) - lastCharacterEnd).toBeGreaterThanOrEqual(450);
    // The line took its slow load: the turn was held from the start, at least 800 ms before the end.
    const firstCharacterStart = Math.min(
      ...log.filter((e) => e.who === 'character' && e.at === 'start').map((e) => e.t)
    );
    expect(lastCharacterEnd - firstCharacterStart).toBeGreaterThanOrEqual(800);
    // (e): no character sound began while the speech engine was still talking.
    for (const e of log.filter((x) => x.at === 'sound'))
      for (const s of speech.filter((x) => x.to > playedAt))
        expect(e.t >= s.from && e.t < s.to, 'a character started while the engine talked').toBe(
          false
        );
  });
});
