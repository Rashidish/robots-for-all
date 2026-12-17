import { expect, test } from '@playwright/test';

// Voice VO-d3 (docs/specs/voice.md §4.6): Read to me on Machines and Electronics topics, the same
// player as Cyber. Headless browsers have no voices, so a stand-in speech engine reads each piece
// word by word, sending the boundary events a phone's voice does.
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

test.describe('Read to me on Machines and Electronics topics (VO-d3)', () => {
  for (const [kind, id] of [
    ['machines', 'crank'],
    ['electronics', 'led']
  ] as const) {
    test(`reads the ${kind} topic aloud and counts the play anonymously`, async ({ page }) => {
      await page.addInitScript(fakeVoice);
      const sent: unknown[] = [];
      await page.route('**/db/rest/v1/rpc/count_voice_plays', async (route) => {
        sent.push(route.request().postDataJSON());
        await route.fulfill({ status: 200, contentType: 'application/json', body: '1' });
      });
      await page.goto(`/${kind}/${id}/`);
      const reader = page.getByRole('region', { name: 'Read to me' });
      await reader.getByRole('button', { name: /Read to me/ }).click();
      await expect(page.locator('.topic-body .ra-w.ra-now')).toHaveCount(1);
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0]).toMatchObject({
        p_events: [expect.objectContaining({ item: `${kind}.${id}`, voice: 'phone' })]
      });
      const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scroll).toBeLessThanOrEqual(360);
    });
  }
});
