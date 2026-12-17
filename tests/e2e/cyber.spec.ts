import { expect, test } from './fixtures';

test.describe('Cyber on a 360 px phone (cyber spec CY-a1)', () => {
  test('the Cyber library lists online-safety topics by family', async ({ page }) => {
    await page.goto('/cyber/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cyber library');
    await expect(page.getByRole('heading', { level: 2 })).toContainText([
      'Lock your accounts',
      'Spot the scam',
      'Kind and private'
    ]);
    // The safety rules for every activity (CY-5) and the note that we never ask for codes (§6).
    await expect(page.getByText('Practise with made-up codes and passwords only.')).toBeVisible();
    await expect(page.getByText(/never ask you for a code/)).toBeVisible();
    // No robot recipes in a library without robots.
    await expect(page.getByRole('heading', { name: /Robots and how/ })).toHaveCount(0);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('a topic has the Lookout Check sections and points to the bank safely (CY-1, CY-5)', async ({
    page
  }) => {
    await page.goto('/cyber/');
    await page.getByRole('link', { name: 'One-time codes', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('One-time codes');
    for (const name of ['How it works', 'Red flags', 'Do this instead', 'If it already happened'])
      await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    // No stand-ins or real part: those are for Machines and Electronics.
    await expect(page.getByRole('heading', { name: /stand-in/i })).toHaveCount(0);
    await expect(page.getByText('the number on your card or in your app').first()).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'From history' })).toContainText('1882');
  });

  test('the numbers in a topic picture are explained right under it (owner report)', async ({
    page
  }) => {
    await page.goto('/cyber/account-takeover/');
    // Screen readers still get the picture's description once, from the picture itself.
    await expect(page.getByRole('img', { name: /A person \(1\) locked out/ })).toBeVisible();
    const key = page.getByTestId('picture-key');
    await expect(key).toBeVisible();
    await expect(key).toContainText('In the picture:');
    await expect(key.locator('.mark')).toHaveText(['1', '2', '3']);
    // The key sits straight after the picture, before the card text.
    const gap = await page.evaluate(() => {
      const pic = document.querySelector('figure.picture [role="img"]');
      const k = document.querySelector('[data-testid="picture-key"]');
      return pic && k ? k.getBoundingClientRect().top - pic.getBoundingClientRect().bottom : -1;
    });
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(40);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360
    );
  });

  test('Grade R shows as R (Book 1 starts at Grade R)', async ({ page }) => {
    await page.goto('/cyber/passwords-and-code-words/');
    await expect(page.getByText('Grades R–12')).toBeVisible();
    // The menu links to the Cyber library.
    await expect(page.locator('nav.bottom a[href="/cyber/"]')).toHaveCount(1);
  });

  test('the Lookout talk kit has a 15-minute session per Book 3 chapter (CY-11)', async ({
    page
  }) => {
    await page.goto('/cyber/');
    await page.getByRole('link', { name: /Lookout talk kit/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lookout talk kit');
    await expect(page.locator('.plan li')).toHaveCount(4);
    await expect(page.locator('[data-session]')).toHaveCount(7);
    const first = page.locator('[data-session="p2-readend-01"]');
    await expect(first.getByRole('heading')).toContainText('Session 1');
    await expect(first.getByText(/approve anything/)).toBeVisible();
    await first.getByRole('link', { name: 'Try at home' }).click();
    await expect(page).toHaveURL(/\/home\/p2-readend-01\/$/);
    await page.goBack();
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('If it happens to you gathers every topic’s help steps (CY-11)', async ({ page }) => {
    await page.goto('/cyber/');
    await page.getByRole('link', { name: /If it happens to you/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('If it happens to you');
    // The first three steps: stop, the bank's number on the card or in the app, report it.
    await expect(page.getByText(/number on your card or in the banking app/)).toBeVisible();
    await expect(page.getByText(/Childline on 116/)).toBeVisible();
    // One closed section per topic; opening one shows that topic's own steps and its link.
    const sim = page.locator('details[data-help="sim-swap"]');
    await sim.locator('summary').click();
    await expect(sim.locator('.steps')).not.toBeEmpty();
    await sim.getByRole('link', { name: /Read all about/ }).click();
    await expect(page).toHaveURL(/\/cyber\/sim-swap\/$/);
    await page.goBack();
    expect(await page.locator('details[data-help]').count()).toBeGreaterThanOrEqual(13);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  // Read to me (CY-b1): headless browsers have no voices, so a stand-in speech engine reads each
  // piece word by word, sending the same boundary events a phone's voice does.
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

  test('Read to me reads a topic aloud, word by word, a page at a time (CY-6, CY-9)', async ({
    page
  }) => {
    await page.addInitScript(fakeVoice);
    await page.goto('/cyber/one-time-codes/');
    const reader = page.getByRole('region', { name: 'Read to me' });
    const play = reader.getByRole('button', { name: /Read to me|Pause/ });
    await expect(reader.locator('.ra-page')).toHaveText(/^Page 1 of \d+$/);
    await play.click();
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    // A word of the page's own text lights up as it is read.
    await expect(page.locator('.topic-body .ra-w.ra-now')).toHaveCount(1);
    const first = await page.locator('.topic-body .ra-now').textContent();
    await expect
      .poll(async () => page.locator('.topic-body .ra-now').textContent())
      .not.toBe(first);
    await play.click();
    await expect(play).toHaveAttribute('aria-pressed', 'false');

    // Next page reads the next section; Back returns.
    await reader.getByRole('button', { name: 'Next page' }).click();
    await expect(reader.locator('.ra-page')).toHaveText(/^Page 2 of /);
    await reader.getByRole('button', { name: 'Back a page' }).click();
    await expect(reader.locator('.ra-page')).toHaveText(/^Page 1 of /);

    // Slower reads at a slower rate; Replay page starts the page again.
    await reader.getByRole('button', { name: 'Slower' }).click();
    await expect(reader.getByRole('button', { name: 'Slower' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    // Faster (VO-8) is pressed instead of Slower; Back 5 seconds starts the paragraph again.
    await reader.getByRole('button', { name: 'Faster' }).click();
    await expect(reader.getByRole('button', { name: 'Faster' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(reader.getByRole('button', { name: 'Slower' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    await reader.getByRole('button', { name: 'Faster' }).click();
    await reader.getByRole('button', { name: 'Slower' }).click();
    await reader.getByRole('button', { name: 'Back 5 seconds' }).click();
    // The phone reads, and says so (VO-9).
    await expect(reader.getByText('Phone’s voice')).toBeVisible();
    await reader.getByRole('button', { name: /Replay page/ }).click();
    await expect
      .poll(async () =>
        page.evaluate(
          () => (window as unknown as { spoken: { rate: number }[] }).spoken.at(-1)?.rate
        )
      )
      .toBeLessThan(1);

    // Big text for the projector, with no sideways scrolling on a phone.
    await reader.getByRole('button', { name: 'Big text' }).click();
    await expect(page.locator('body')).toHaveClass(/ra-big/);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('each page read is counted anonymously (VO-12)', async ({ page }) => {
    await page.addInitScript(fakeVoice);
    const sent: { body: unknown; auth: string | undefined }[] = [];
    await page.route('**/db/rest/v1/rpc/count_voice_plays', async (route) => {
      sent.push({
        body: route.request().postDataJSON(),
        auth: route.request().headers()['authorization']
      });
      await route.fulfill({ status: 200, contentType: 'application/json', body: '1' });
    });
    await page.goto('/cyber/one-time-codes/');
    const reader = page.getByRole('region', { name: 'Read to me' });
    await reader.getByRole('button', { name: /Read to me/ }).click();
    await expect.poll(() => sent.length).toBe(1);
    const body = sent[0]?.body as { p_events: Record<string, unknown>[]; p_who: unknown };
    expect(body.p_events).toEqual([
      expect.objectContaining({ item: 'cyber.one-time-codes', voice: 'phone', language: 'en' })
    ]);
    expect(Object.keys(body.p_events[0] ?? {}).sort()).toEqual([
      'day',
      'item',
      'language',
      'voice'
    ]);
    expect(body.p_who).toBeNull();
    expect(sent[0]?.auth).toBeUndefined();
    // Pausing and playing the same page again isn't another play.
    await reader.getByRole('button', { name: /Pause/ }).click();
    await reader.getByRole('button', { name: /Read to me/ }).click();
    await page.waitForTimeout(300);
    expect(sent).toHaveLength(1);
  });

  test('a school that switched voice off hides Read to me for its members (VO-11)', async ({
    page
  }) => {
    await page.addInitScript(fakeVoice);
    // An adult whose kept module list says voice is off; the fresh list (offline here) can't come.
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
    await page.goto('/cyber/one-time-codes/');
    await expect(page.locator('.topic-body')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Read to me' })).toBeHidden();
  });

  test('without a voice on the phone, Read to me says so (CY-6)', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
      delete (window as unknown as Record<string, unknown>)['speechSynthesis'];
    });
    await page.goto('/cyber/one-time-codes/');
    await expect(page.getByText(/can’t read aloud/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next page' })).toBeHidden();
  });

  test('a reviewed recording plays before the device voice, lighting words by time (CY-7)', async ({
    page
  }) => {
    // No topic has a recording until the owner records or approves one (CY-0), so this test adds
    // one for page 1 to the built page; page 2 has none and falls back to the device's voice.
    await page.addInitScript(fakeVoice);
    await page.addInitScript(() => {
      class FakeAudio {
        currentTime = 0;
        playbackRate = 1;
        src: string;
        onended: (() => void) | null = null;
        private timer = 0;
        constructor(src: string) {
          this.src = src;
          (window as unknown as { audios: FakeAudio[] }).audios.push(this);
        }
        play() {
          this.timer = window.setInterval(() => {
            this.currentTime += 0.1 * this.playbackRate;
            if (this.currentTime > 3) {
              this.pause();
              this.onended?.();
            }
          }, 50);
          return Promise.resolve();
        }
        pause() {
          clearInterval(this.timer);
        }
      }
      (window as unknown as { audios: FakeAudio[] }).audios = [];
      Object.defineProperty(window, 'Audio', { value: FakeAudio, configurable: true });
    });
    const url = '/cyber/one-time-codes/';
    await page.goto(url);
    // The words on page 1, counted the way the reader counts them.
    const count = await page.evaluate(() => {
      let n = 0;
      let first = true;
      for (const child of Array.from(document.querySelector('.topic-body')?.children ?? [])) {
        if (child.tagName === 'H2' && !first) break;
        first = false;
        const els = child.matches('h2, h3, h4, p, li')
          ? [child]
          : Array.from(child.querySelectorAll('h2, h3, h4, p, li'));
        for (const el of els) {
          if (el.tagName === 'LI' && el.querySelector('p, li')) continue;
          n += (el.textContent ?? '').match(/\S+/g)?.length ?? 0;
        }
      }
      return n;
    });
    const narration = {
      voice: 'ai',
      credit: 'test',
      pages: [
        { audio: '/_astro/test-page-1.opus', starts: [...Array(count).keys()].map((i) => i * 0.1) }
      ]
    };
    await page.route('**/_astro/test-page-1.opus', (route) =>
      route.fulfill({ status: 200, contentType: 'audio/ogg', body: Buffer.from('OggS') })
    );
    await page.route(`**${url}`, async (route) => {
      const response = await route.fetch();
      const html = (await response.text())
        .replace(
          'class="read-aloud"',
          `class="read-aloud" data-narration='${JSON.stringify(narration)}'`
        )
        // The Save audio row the page shows when it has a recording (VO-b2).
        .replace(
          '<div class="ra-controls"',
          '<p class="ra-save-row"><button type="button" class="ra-small" data-ra="save">Save audio</button><span class="ra-save-status" role="status"></span></p><div class="ra-controls"'
        );
      await route.fulfill({ response, body: html });
    });
    await page.reload();
    const reader = page.getByRole('region', { name: 'Read to me' });
    // Save audio fetches every page's recording now, so the phone keeps it for offline (VO-7).
    let fetched = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/_astro/test-page-1.opus')) fetched++;
    });
    await reader.getByRole('button', { name: 'Save audio' }).click();
    await expect(reader.getByRole('status')).toHaveText('Saved on this phone for offline.');
    expect(fetched).toBeGreaterThan(0);
    const play = reader.getByRole('button', { name: /Read to me|Pause/ });
    await play.click();
    // The recording plays (the device voice says nothing) and the lit word moves with its clock.
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { audios: unknown[] }).audios.length))
      .toBe(1);
    const spoken = () =>
      page.evaluate(() => (window as unknown as { spoken: unknown[] }).spoken.length);
    expect(await spoken()).toBe(0);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const words = Array.from(document.querySelectorAll('.topic-body .ra-w'));
          return words.findIndex((w) => w.classList.contains('ra-now'));
        })
      )
      .toBeGreaterThan(3);
    // Slower slows the recording.
    await reader.getByRole('button', { name: 'Slower' }).click();
    expect(
      await page.evaluate(
        () => (window as unknown as { audios: { playbackRate: number }[] }).audios[0]?.playbackRate
      )
    ).toBeLessThan(1);
    // At the end of the recording, page 2 has none, so the device's voice reads it.
    await expect(reader.locator('.ra-page')).toHaveText(/^Page 2 of /, { timeout: 15_000 });
    await expect.poll(spoken).toBeGreaterThan(0);
  });
});
