import { expect, test } from './fixtures';

// How-to guides in the electronics lab on a 360 px phone (guides spec GD-1 to GD-4): the
// first-time tour, Help with How do I…?, steps that point at the real control and never cover
// it, and a task that ends when the learner has done it.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // The full lab (guides GD-7: a new device starts at stage 1; tests/e2e/lab-stages.spec.ts).
    localStorage.setItem('rfa-lab-everything', '1');
    if (!localStorage.getItem('rfa-lab-view')) localStorage.setItem('rfa-lab-view', 'board');
  });
});

const overlap = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('the tour starts once, can be skipped and replayed, and never covers its control', async ({
  page
}) => {
  await page.goto('/electronics/lab/');
  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText('Find your way round the lab');
  await expect(bubble).toContainText('Step 1 of 6');
  await expect(bubble).toBeFocused();

  // Step 1 points at the parts row: the bubble is clear of it.
  const tray = await page.getByRole('toolbar', { name: 'Parts' }).boundingBox();
  const box = await bubble.boundingBox();
  expect(tray && box && overlap(tray, box)).toBe(false);

  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('Step 2 of 6');
  await expect(bubble).toContainText('library');
  await bubble.getByRole('button', { name: 'Back' }).click();
  await expect(bubble).toContainText('Step 1 of 6');
  await bubble.getByRole('button', { name: 'Skip' }).click();
  await expect(bubble).toBeHidden();

  // Seen: no tour on the next visit, but Help replays it.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Help' })).toBeVisible();
  await expect(bubble).toBeHidden();
  await page.getByRole('button', { name: 'Help' }).click();
  await page.getByRole('button', { name: 'Show me round again' }).click();
  await expect(bubble).toContainText('Step 1 of 6');
  for (let i = 1; i < 6; i++) await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('Step 6 of 6');
  await bubble.getByRole('button', { name: 'Done' }).click();
  await expect(bubble).toBeHidden();
  // Escape closes a guide too (keyboard).
  await page.getByRole('button', { name: 'Help' }).click();
  await page.getByRole('button', { name: 'Show me round again' }).click();
  await page.keyboard.press('Escape');
  await expect(bubble).toBeHidden();
});

test('How do I… connect a wire? points at Wire and the board, and ends when a wire is made', async ({
  page
}) => {
  await page.addInitScript(() => localStorage.setItem('rfa-guide-tour:lab', '1'));
  await page.goto('/electronics/lab/');
  await page.getByRole('button', { name: 'Help' }).click();
  const menu = page.getByRole('region', { name: 'Help' });
  await expect(menu.getByRole('button', { name: 'Add a part' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Take a snapshot' })).toBeVisible();
  await menu.getByRole('button', { name: 'Connect a wire' }).click();

  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toContainText('Tap Wire.');
  const wireButton = page.locator('[data-guide="wire"]');
  const a = await wireButton.boundingBox();
  const b = await bubble.boundingBox();
  expect(a && b && overlap(a, b)).toBe(false);

  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('first hole or leg');
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('circuit is complete');
  // The last step has no Done: the task waits for the wire (GD-4).
  await expect(bubble.getByRole('button', { name: 'Done' })).toBeHidden();

  // The tool still works under a guide: make a wire the keyboard way (touch taps holes).
  await page.getByText('Place by hole name').click();
  await page.getByRole('textbox', { name: 'From' }).fill('a1');
  await page.getByRole('textbox', { name: 'To', exact: true }).fill('a5');
  await page.getByRole('button', { name: 'Add wire' }).press('Enter');
  await expect(bubble).toContainText('Well done');
  await bubble.getByRole('button', { name: 'Done' }).click();
  await expect(bubble).toBeHidden();
});

test('a panel ? shows one line, and Show me starts that walkthrough (GD-5)', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rfa-guide-tour:lab', '1'));
  await page.goto('/electronics/lab/');
  // The ? after the parts row; it says which task it explains.
  const hints = page.getByRole('button', { name: 'Hint', exact: true });
  const hint = hints.first();
  await expect(hint).toBeVisible();
  await expect(hint).toHaveAccessibleDescription('Add a part');
  await expect(hint).toHaveAttribute('aria-expanded', 'false');
  await hint.click();
  await expect(hint).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Pick a part here, then tap the board to place it.')).toBeVisible();
  await page.getByRole('button', { name: 'Show me' }).click();
  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText('Step 1 of 3');
  // Each panel with a guide has its own ?, and nothing scrolls sideways at 360 px.
  expect(await hints.count()).toBeGreaterThan(1);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(wide).toBe(false);
});

test('an empty board offers Show me for adding a part (GD-5)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('rfa-guide-tour:lab', '1');
    localStorage.setItem('rfa-lab-view', 'breakout');
  });
  await page.goto('/electronics/lab/');
  const empty = page.locator('p.muted', { hasText: 'Nothing on the board yet.' });
  await expect(empty).toBeVisible();
  await empty.getByRole('button', { name: 'Show me' }).click();
  await expect(page.getByTestId('guide-bubble')).toContainText('Step 1 of 3');
});

test('each guide step can be read aloud, and the next step stops the reading (GD-6)', async ({
  page
}) => {
  // The phone's voice, recorded instead of spoken: what was read and when it was stopped.
  await page.addInitScript(() => {
    const said: string[] = [];
    let cancels = 0;
    (window as unknown as { __said: string[]; __cancels: () => number }).__said = said;
    (window as unknown as { __cancels: () => number }).__cancels = () => cancels;
    class Utterance {
      text: string;
      lang = '';
      rate = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance });
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speak: (u: Utterance) => said.push(u.text),
        cancel: () => {
          cancels++;
        },
        getVoices: () => [],
        // Still talking until stopped, as a long step would be.
        speaking: true,
        pending: false,
        addEventListener: () => {},
        removeEventListener: () => {}
      }
    });
  });
  await page.goto('/electronics/lab/');
  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toContainText('Step 1 of 6');
  const read = bubble.getByTestId('guide-read-aloud');
  await expect(read).toHaveText(/Read aloud/);
  await read.click();
  await expect(read).toHaveText(/Stop reading/);
  const said = () => page.evaluate(() => (window as unknown as { __said: string[] }).__said);
  await expect.poll(said).toEqual(['Tap a part here, then tap the board to put it there.']);
  await expect(bubble).toContainText(/Phone.s voice/);

  // The next step stops the reading; its own words are read only when asked.
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('Step 2 of 6');
  await expect(read).toHaveText(/Read aloud/);
  expect(
    await page.evaluate(() => (window as unknown as { __cancels: () => number }).__cancels())
  ).toBeGreaterThan(0);
  expect(await said()).toHaveLength(1);
});

test('a guide opened and skipped is counted signed out, with only the month (GD-12)', async ({
  page
}) => {
  const sent: { auth: string | undefined; cookie: string | undefined; body: unknown }[] = [];
  await page.route('**/db/rest/v1/rpc/count_guide_events', async (route) => {
    const req = route.request();
    sent.push({
      auth: req.headers()['authorization'],
      cookie: req.headers()['cookie'],
      body: req.postDataJSON()
    });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '2' });
  });
  await page.addInitScript(() => localStorage.setItem('rfa-guide-tour:lab', '1'));
  await page.goto('/electronics/lab/');
  await page.getByRole('button', { name: 'Help' }).click();
  await page
    .getByRole('region', { name: 'Help' })
    .getByRole('button', { name: 'Connect a wire' })
    .click();
  const bubble = page.getByTestId('guide-bubble');
  await bubble.getByRole('button', { name: 'Next' }).click();
  await bubble.getByRole('button', { name: 'Skip' }).click();
  await expect(bubble).toBeHidden();

  await expect
    .poll(() => sent.flatMap((s) => (s.body as { p_events: unknown[] }).p_events).length)
    .toBe(2);
  const month = await page.evaluate(() => {
    const d = new Date();
    return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  expect(sent.flatMap((s) => (s.body as { p_events: unknown[] }).p_events)).toEqual([
    { tool: 'lab', guide: 'connect-wire', step: 1, event: 'opened', month },
    { tool: 'lab', guide: 'connect-wire', step: 2, event: 'skipped', month }
  ]);
  for (const s of sent) {
    expect(s.auth).toBeUndefined();
    expect(s.cookie).toBeUndefined();
  }
  // Sent: nothing waits on the phone.
  expect(await page.evaluate(() => localStorage.getItem('rfa-guide-counts'))).toBeNull();
});

test('a Junior lesson gets the picture guide in the lab, with no words on screen (GD-b3b)', async ({
  page
}) => {
  // Reviewers try it on the drafts preview's lab with ?junior; Junior lessons get it on the page.
  await page.goto('/electronics/lab/?junior');
  const open = page.getByTestId('junior-guide-open');
  await expect(open).toBeVisible();
  // No worded tour or Help in its place.
  await expect(page.getByTestId('guide-bubble')).toHaveCount(0);
  await open.click();
  const guide = page.getByTestId('junior-guide');
  await expect(guide).toBeVisible();
  await expect(page.getByTestId('junior-guide-finger')).toBeVisible();
  const shown = await guide.evaluate((el) =>
    [...el.children]
      .filter((c) => !c.classList.contains('visually-hidden'))
      .map((c) => c.textContent ?? '')
      .join('')
  );
  expect(shown.trim()).toBe('');
  await expect(guide.locator('[aria-live]')).toContainText('Tap a part here');
  // The parts, the board, the wire and the status box; Build it step by step needs a lesson's
  // starting circuit, so that step is left out here.
  for (let i = 0; i < 3; i++) await page.getByTestId('junior-guide-next').click();
  await expect(guide.locator('[aria-live]')).toContainText('when your light can go on');
  await page.getByTestId('junior-guide-next').click();
  await expect(guide).toHaveCount(0);
});
