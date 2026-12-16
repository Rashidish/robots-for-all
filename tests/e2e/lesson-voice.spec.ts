import { expect, test } from '@playwright/test';

// Voice VO-d1 (docs/specs/voice.md §4.2): Read to me on lesson pages reads the safety notes first,
// then each step. Headless browsers have no voices, so a stand-in speech engine reads each piece
// word by word, sending the same boundary events a phone's voice does (as in cyber.spec.ts).
const fakeVoice = () => {
  const spoken: { text: string; rate: number }[] = [];
  let timers: number[] = [];
  const synth = {
    speaking: false,
    getVoices: () => [{ lang: 'en-ZA', localService: true, name: 'test', default: true }],
    cancel() {
      timers.forEach((t) => clearTimeout(t));
      timers = [];
    },
    pause() {},
    resume() {},
    speak(u: {
      text: string;
      rate: number;
      onboundary?: (e: { charIndex: number }) => void;
      onend?: () => void;
    }) {
      spoken.push({ text: u.text, rate: u.rate });
      const starts = [...u.text.matchAll(/\S+/g)].map((m) => m.index);
      starts.forEach((charIndex, i) =>
        timers.push(window.setTimeout(() => u.onboundary?.({ charIndex }), 40 * (i + 1)))
      );
      timers.push(window.setTimeout(() => u.onend?.(), 40 * (starts.length + 1)));
    },
    addEventListener() {}
  };
  class Utterance {
    text: string;
    lang = '';
    rate = 1;
    voice: unknown = null;
    onboundary: unknown = null;
    onend: unknown = null;
    onerror: unknown = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', {
    value: Utterance,
    configurable: true
  });
  (window as unknown as { spoken: typeof spoken }).spoken = spoken;
};

test.describe('Read to me on lessons (VO-d1)', () => {
  test('reads the safety notes first, then each step, and counts the play anonymously', async ({
    page
  }) => {
    await page.addInitScript(fakeVoice);
    const sent: unknown[] = [];
    await page.route('**/db/rest/v1/rpc/count_voice_plays', async (route) => {
      sent.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: 'application/json', body: '1' });
    });
    await page.goto('/lessons/p1-crank-01/');
    const reader = page.getByRole('region', { name: 'Read to me' });
    const steps = await page.locator('.lesson-body h2').count();
    // One page for the safety notes, then one per step.
    await expect(reader.locator('.ra-page')).toHaveText(`Page 1 of ${steps + 1}`);
    await reader.getByRole('button', { name: /Read to me/ }).click();
    const note = (await page.locator('.safety li').first().textContent()) ?? '';
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { spoken: { text: string }[] }).spoken.map((s) => s.text).join(' ')
        )
      )
      .toContain(note.trim().split(/\s+/).slice(0, 3).join(' '));
    // The words of the safety notes light up as they are read.
    await expect(page.locator('.safety .ra-w.ra-now')).toHaveCount(1);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toMatchObject({
      p_events: [expect.objectContaining({ item: 'lesson.p1-crank-01', voice: 'phone' })]
    });
    await reader.getByRole('button', { name: /Pause/ }).click();

    // The next page is the first step, Predict.
    await reader.getByRole('button', { name: 'Next page' }).click();
    await expect(reader.locator('.ra-page')).toHaveText(`Page 2 of ${steps + 1}`);
    await reader.getByRole('button', { name: /Read to me/ }).click();
    await expect(page.locator('.lesson-body .ra-w.ra-now')).toHaveCount(1);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('a school that switched voice off hides Read to me on lessons (VO-11)', async ({ page }) => {
    await page.addInitScript(fakeVoice);
    await page.route('**/db/**', (route) => route.abort());
    await page.addInitScript(() => {
      localStorage.setItem(
        'rfa-session',
        JSON.stringify({ userId: 'U1', accessToken: 'h.e30.s', refreshToken: 'r', expiresAt: 1 })
      );
      localStorage.setItem(
        'rfa-modules:U1',
        JSON.stringify([
          {
            organisation_id: 'o1',
            organisation: 'A school',
            module: 'voice',
            stopped_by: 'organisation'
          }
        ])
      );
    });
    await page.goto('/lessons/p1-crank-01/');
    await expect(page.locator('.lesson-body')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Read to me' })).toBeHidden();
  });
});
