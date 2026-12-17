import { expect, test } from '@playwright/test';

// Voice VO-d4 (docs/specs/voice.md use case 8): Read to me on teacher course modules, the same
// player as lessons and topics. Headless browsers have no voices, so a stand-in speech engine reads
// each piece word by word, sending the boundary events a phone's voice does.
const fakeVoice = () => {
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
      onboundary?: (e: { charIndex: number }) => void;
      onend?: () => void;
    }) {
      const starts = [...u.text.matchAll(/\S+/g)].map((m) => m.index);
      starts.forEach((charIndex, i) =>
        timers.push(window.setTimeout(() => u.onboundary?.({ charIndex }), 40 * (i + 1)))
      );
      timers.push(window.setTimeout(() => u.onend?.(), 40 * (starts.length + 1)));
    },
    addEventListener() {}
  };
  class Utterance {
    lang = '';
    rate = 1;
    voice: unknown = null;
    onboundary: unknown = null;
    onend: unknown = null;
    onerror: unknown = null;
    constructor(public text: string) {}
  }
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', {
    value: Utterance,
    configurable: true
  });
};

test('reads a course module aloud, a page per section, and counts the play (VO-d4)', async ({
  page
}) => {
  await page.addInitScript(fakeVoice);
  const sent: unknown[] = [];
  await page.route('**/db/rest/v1/rpc/count_voice_plays', async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json', body: '1' });
  });
  await page.goto('/courses/ai-robotics/ai-what-it-is/');
  const reader = page.getByRole('region', { name: 'Read to me' });
  await expect(reader.getByText(/Page 1 of 3/)).toBeVisible();
  await reader.getByRole('button', { name: /Read to me/ }).click();
  await expect(page.locator('.module-body .ra-w.ra-now')).toHaveCount(1);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({
    p_events: [expect.objectContaining({ item: 'courses.ai-what-it-is', voice: 'phone' })]
  });
  // The check below the module is not read.
  await expect(page.locator('[data-course-check] .ra-w')).toHaveCount(0);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll).toBeLessThanOrEqual(360);
});
