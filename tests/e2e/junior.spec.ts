// Junior (Grades R–2; spec docs/specs/junior.md, ADR-0019) on a 360 px phone: picture cards are
// tapped into a row and drive the robot on a grid, the way CAPS writes moves for each grade. Found and tapped by their
// spoken names (what a screen reader says), the way a child taps the pictures without reading.
import { expect, test, openMore } from './fixtures';

const tap = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('group', { name: 'Blocks' }).getByRole('button', { name, exact: true }).click();

test.describe('Junior (Grades R–2)', () => {
  test('a Grade 1 mission: direction arrows with the repeat number under the card (CAPS)', async ({
    page
  }) => {
    await page.goto('/junior/code/#rhino-to-water');
    await expect(page.getByRole('heading', { name: 'Rhino to the water' })).toBeVisible();
    const row = page.getByRole('list', { name: 'Your program' });
    // A number needs a card to go under first.
    await tap(page, 'Three times');
    await expect(page.getByText('Tap an arrow first, then the number.')).toBeAttached();
    await expect(row.getByRole('button')).toHaveCount(0);
    for (const b of ['Go right', 'Three times', 'Go down', 'Three times']) await tap(page, b);
    // Two cards, each with its number under it.
    await expect(row.getByRole('button')).toHaveCount(2);
    await expect(row.getByRole('button', { name: /^Go down, Three times/ })).toBeVisible();
    // Tapping a card in the row takes it out, number and all; tap it back in.
    await row.getByRole('button', { name: /^Go down, Three times/ }).click();
    await expect(row.getByRole('button')).toHaveCount(1);
    for (const b of ['Go down', 'Three times']) await tap(page, b);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Well done! The best way!')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('img', { name: /The robot is at D4/ })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
    await page.reload();
    await expect(
      page.getByRole('button', { name: '9. Rhino to the water (2 stars)' })
    ).toBeVisible();
  });

  test('a reviewed recording says the words when there is one; the phone says the rest (VO-c1)', async ({
    page
  }) => {
    // No phrase recordings exist until the owner approves them (VO-a), so this test gives the page
    // one, for "Oops, a rock! Try again.", the way the build would.
    await page.addInitScript(() => {
      const spoken: string[] = [];
      const audios: string[] = [];
      const synth = {
        speaking: false,
        pending: false,
        getVoices: () => [],
        cancel() {},
        speak(u: { text: string; onend?: () => void }) {
          spoken.push(u.text);
          window.setTimeout(() => u.onend?.(), 20);
        }
      };
      class Utterance {
        text: string;
        lang = '';
        onend: unknown = null;
        onerror: unknown = null;
        constructor(text: string) {
          this.text = text;
        }
      }
      class FakeAudio {
        onended: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(src: string) {
          audios.push(src);
        }
        play() {
          window.setTimeout(() => this.onended?.(), 50);
          return Promise.resolve();
        }
        pause() {}
      }
      Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
      Object.defineProperty(window, 'SpeechSynthesisUtterance', {
        value: Utterance,
        configurable: true
      });
      Object.defineProperty(window, 'Audio', { value: FakeAudio, configurable: true });
      Object.assign(window, { spoken, audios });
    });
    const phrases = {
      on: true,
      phrases: {
        ai: true,
        clips: { 'Oops, a rock! Try again.': { audio: '/_astro/test-oops.opus' } }
      }
    };
    await page.route('**/junior/code/', async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace(
        /data-voice='[^']*'/,
        `data-voice='${JSON.stringify(phrases)}'`
      );
      await route.fulfill({ response, body: html });
    });
    await page.goto('/junior/code/#rhino-to-water');
    await page.getByRole('button', { name: 'Say the block names' }).click();
    await expect(page.getByText('Voice made with AI')).toBeVisible();
    for (const b of ['Go down', 'Go right']) await tap(page, b);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Oops, a rock! Try again.')).toBeVisible({ timeout: 10_000 });
    const heard = () => page.evaluate(() => (window as unknown as { audios: string[] }).audios);
    await expect.poll(heard, { timeout: 10_000 }).toContain('/_astro/test-oops.opus');
    // The block names have no recording, so the phone said them; never the recorded words.
    const said = await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
    expect(said).toContain('Go down');
    expect(said).not.toContain('Oops, a rock! Try again.');
  });

  test('a school that switched voice off has no speak button in Junior (VO-11)', async ({
    page
  }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id: 'L1', at: Date.now() }));
      localStorage.setItem(
        'rfa-modules:L1',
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
    await page.route('**/db/**', (route) => route.abort());
    await page.goto('/junior/code/#rhino-to-water');
    await expect(page.getByRole('button', { name: 'Big screen' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Say the block names' })).toHaveCount(0);
  });

  test('bumping a rock says try again and the robot stays put', async ({ page }) => {
    await page.goto('/junior/code/#rhino-to-water');
    for (const b of ['Go down', 'Go right']) await tap(page, b);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Oops, a rock! Try again.')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('img', { name: /The robot is at A2/ })).toBeVisible();
  });

  test('a Grade 2 mission uses forward and turns', async ({ page }) => {
    await page.goto('/junior/code/#bus-to-school');
    const blocks = page.getByRole('group', { name: 'Blocks' });
    for (const b of ['Forward', 'Turn left', 'Turn right']) {
      await expect(blocks.getByRole('button', { name: b, exact: true })).toBeVisible();
    }
    await expect(blocks.getByRole('button', { name: 'Go up', exact: true })).toHaveCount(0);
  });

  test('the code editor links to the Junior tab, and Junior works offline after a visit', async ({
    page,
    context
  }) => {
    await page.goto('/code/');
    // The Junior tab's home, not the picture blocks themselves (junior-tab JT-2), from More (CE-9).
    await (await openMore(page)).getByRole('link', { name: 'Junior' }).click();
    await expect(page).toHaveURL(/\/junior\/$/);
    await page.getByTestId('junior-tile-code').focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/junior\/code\/$/);
    await expect(page.getByRole('heading', { name: 'Bee to the flower' })).toBeVisible();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Bee to the flower' })).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    // Grade R: one arrow slides the bee until the edge stops it (CAPS Terms 1–2).
    await tap(page, 'Go right');
    await tap(page, 'Go down');
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Well done! The best way!')).toBeVisible({ timeout: 10_000 });
    await context.setOffline(false);
  });
});

test.describe('Junior printables and projector (step 2)', () => {
  const pdfPages = async (page: import('@playwright/test').Page) => {
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    return (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  };

  test('arrow cards print on two A4 pages; each mission sheet on one', async ({ page }) => {
    // The cards are in the grown-ups' corner (junior-tab JT-8).
    await page.goto('/junior/teacher/');
    await page.getByRole('link', { name: 'Arrow cards' }).click();
    await expect(page).toHaveURL(/\/junior\/code\/cards\/$/);
    await expect(page.getByRole('heading', { name: 'Arrow cards' })).toBeVisible();
    expect(await pdfPages(page)).toBe(3);
    for (const id of ['bee-to-flower', 'rhino-to-water', 'bus-to-school']) {
      await page.goto(`/junior/code/sheet/${id}/`);
      await expect(page.getByRole('img').first()).toBeVisible();
      expect(await pdfPages(page), `${id} sheet pages`).toBe(1);
    }
  });

  test('each mission has its sheet in the corner; Big screen makes the blocks bigger', async ({
    page
  }) => {
    // The sheets are grown-ups' links (junior-tab JT-8): in the corner's mission planner.
    await page.goto('/junior/teacher/');
    await expect(page.locator('a[href="/junior/code/sheet/rhino-to-water/"]')).toHaveText(
      'Print this mission'
    );
    await page.goto('/junior/code/#rhino-to-water');
    await expect(page.getByRole('link', { name: 'Print this mission' })).toHaveCount(0);
    const forward = page
      .getByRole('group', { name: 'Blocks' })
      .getByRole('button', { name: 'Go right', exact: true });
    const before = (await forward.boundingBox())?.height ?? 0;
    const big = page.getByRole('button', { name: 'Big screen' });
    await big.click();
    await expect(big).toHaveAttribute('aria-pressed', 'true');
    await expect
      .poll(async () => (await forward.boundingBox())?.height ?? 0)
      .toBeGreaterThan(before);
    await big.click();
    await expect(big).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('Junior mission kinds and card limits (step 4)', () => {
  const tap = (page: import('@playwright/test').Page, name: string) =>
    page.getByRole('group', { name: 'Blocks' }).getByRole('button', { name, exact: true }).click();

  test('predict: tap the square where the bee stops, then watch', async ({ page }) => {
    await page.goto('/junior/code/#bee-where-it-stops');
    await expect(page.locator('.task')).toHaveText('Where will it stop? Tap the square.');
    await expect(page.getByRole('group', { name: 'Blocks' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Square B2' }).click();
    await expect(page.getByText('Not quite. Watch, then try again.')).toBeVisible({
      timeout: 10_000
    });
    // Tapping the mission again starts it again.
    await page.getByRole('button', { name: /^2\. / }).click();
    await page.getByRole('button', { name: 'Square C2' }).click();
    await expect(page.getByText("Yes, that's right!")).toBeVisible({ timeout: 10_000 });
  });

  test('choose: the shortest way that works', async ({ page }) => {
    await page.goto('/junior/code/#rhino-shortest-way');
    await page.getByRole('button', { name: /^Way 3:/ }).click();
    await expect(page.getByText('Not quite. Watch, then try again.')).toBeVisible({
      timeout: 15_000
    });
    await page.getByRole('button', { name: /^Way 2:/ }).click();
    await expect(page.getByText("Yes, that's right!")).toBeVisible({ timeout: 15_000 });
  });

  test('complete: the given cards stay; fill the empty box', async ({ page }) => {
    await page.goto('/junior/code/#rhino-fill-the-gap');
    const row = page.getByRole('list', { name: 'Your program' });
    await expect(row.getByRole('img', { name: 'Empty box' })).toHaveCount(1);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Fill the empty box first.')).toBeVisible();
    await row
      .getByRole('button', { name: /^Go right/ })
      .first()
      .click();
    await expect(page.getByText('This card stays.')).toBeVisible();
    await tap(page, 'Go down');
    await expect(row.getByRole('img', { name: 'Empty box' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Well done! The best way!')).toBeVisible({ timeout: 15_000 });
  });

  test('Parsons cards: each card once, with a count; a card limit says how many are left', async ({
    page
  }) => {
    await page.goto('/junior/code/#bee-pack-the-cards');
    const blocks = page.getByRole('group', { name: 'Blocks' });
    await blocks.getByRole('button', { name: 'Go right, 2 left' }).click();
    await blocks.getByRole('button', { name: 'Go down, 1 left' }).click();
    await blocks.getByRole('button', { name: 'Go right, 1 left' }).click();
    await expect(blocks.getByRole('button', { name: 'Go right, 0 left' })).toBeDisabled();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Well done! The best way!')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /^25\. / }).click();
    await expect(page.getByText('6 left', { exact: true })).toBeVisible();
    await tap(page, 'Forward');
    await expect(page.getByText('5 left', { exact: true })).toBeVisible();
  });

  test('shorten: it works already; fewer cards earn the stars', async ({ page }) => {
    await page.goto('/junior/code/#rhino-make-it-shorter');
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('It works. Can you use fewer cards?')).toBeVisible({
      timeout: 15_000
    });
    await page.getByRole('button', { name: 'Clear' }).click();
    for (const b of ['Go right', 'Three times', 'Go down', 'Two times']) await tap(page, b);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Well done! The best way!')).toBeVisible({ timeout: 15_000 });
  });
});

test.describe('Junior lessons (step 8)', () => {
  test('a Grade R lesson shows Junior, Grade R and its CAPS codes, and opens its mission and sheet', async ({
    page
  }) => {
    await page.goto('/junior/build/');
    await expect(page.getByRole('link', { name: 'Rolling cardboard cart' })).toHaveCount(0);
    await page.getByRole('link', { name: 'What is a robot?' }).click();
    await expect(page.getByRole('heading', { name: 'What is a robot?', level: 1 })).toBeVisible();
    const facts = page.locator('.facts');
    await expect(facts).toContainText('Junior');
    await expect(facts).toContainText('Grade R');
    await expect(page.getByRole('heading', { name: 'Try', exact: true, level: 2 })).toBeVisible();
    await expect(
      page.getByText('CAPS Coding and Robotics (Foundation Phase): R.1, R.2, R.6, D.1, C.3')
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Print the answer sheet' })).toHaveCount(0);
    expect((await page.request.get('/lessons/j-robot-01/answer-sheet/')).status()).toBe(404);
    await page.getByRole('link', { name: 'Print the “Three steps to the flower” sheet' }).click();
    await expect(page).toHaveURL(/\/junior\/code\/sheet\/bee-first-steps\/$/);
    await page.goBack();
    await page.getByRole('link', { name: 'Open “Three steps to the flower”' }).click();
    await expect(page.getByRole('heading', { name: 'Three steps to the flower' })).toBeVisible();
    for (let i = 0; i < 3; i++)
      await page
        .getByRole('group', { name: 'Blocks' })
        .getByRole('button', { name: 'Go right', exact: true })
        .click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Well done! The best way!')).toBeVisible({ timeout: 10_000 });
  });

  test('Junior lessons sit in the Junior tab, by grade and along their chain, and lead to Grade 3', async ({
    page
  }) => {
    // The lessons list keeps them out and points to the Junior tab instead (junior-tab JT-2).
    await page.goto('/lessons/');
    await expect(page.getByRole('link', { name: 'What is a robot?' })).toHaveCount(0);
    await page.getByRole('link', { name: /Grades R–2: the Junior tab/ }).click();
    await expect(page).toHaveURL(/\/junior\/$/);
    await page.goto('/junior/build/');
    const titles = await page.getByTestId('junior-build').getByRole('link').allTextContents();
    expect(titles.slice(0, 6).map((t) => t.trim())).toEqual([
      'What is a robot?',
      'Tap it and it moves',
      'Robots that help us',
      'Build a robot model',
      'Safe on screens and online',
      'Robots at work'
    ]);
    await page.goto('/lessons/j-work-01/');
    await expect(page.locator('.facts')).toContainText('Grade 2');
    await expect(page.getByRole('link', { name: 'Rolling cardboard cart' })).toBeVisible();
  });
});

test.describe('Junior Grade 2 board features (step 5)', () => {
  const tap = (page: import('@playwright/test').Page, name: string) =>
    page.getByRole('group', { name: 'Blocks' }).getByRole('button', { name, exact: true }).click();
  const play = async (page: import('@playwright/test').Page, cards: string[]) => {
    const clear = page.getByRole('button', { name: 'Clear' });
    if (await clear.isEnabled()) await clear.click();
    for (const c of cards) await tap(page, c);
    await page.getByRole('button', { name: 'Play' }).click();
  };

  test('goals in order, with fire to keep away from', async ({ page }) => {
    await page.goto('/junior/code/#rhino-water-then-home');
    await expect(page.getByRole('heading', { name: 'First the water, then home' })).toBeVisible();
    // Straight home first: the water hasn't been collected yet.
    await play(page, ['Turn right', 'Forward', 'Three times']);
    await expect(page.getByText('Collect them in order first.')).toBeVisible({ timeout: 15_000 });
    // Through the fire.
    await play(page, ['Forward', 'Turn right', 'Forward']);
    await expect(page.getByText('Oops, fire! Try again.')).toBeVisible({ timeout: 15_000 });
    await play(page, [
      'Forward',
      'Three times',
      'Turn right',
      'Forward',
      'Three times',
      'Turn right',
      'Forward',
      'Three times'
    ]);
    await expect(page.getByText('Well done! The best way!')).toBeVisible({ timeout: 20_000 });
  });

  test('jump the log, coming in from outside and leaving from the goal', async ({ page }) => {
    await page.goto('/junior/code/#bus-jump-the-log');
    await expect(page.getByRole('img', { name: /The robot is outside the board/ })).toBeVisible();
    // Walking into the log bumps.
    await play(page, ['Forward', 'Two times']);
    await expect(page.getByText('Oops, a rock! Try again.')).toBeVisible({ timeout: 15_000 });
    await play(page, ['Forward', 'Jump', 'Forward', 'Two times']);
    await expect(page.getByText('Well done! The best way!')).toBeVisible({ timeout: 15_000 });
  });

  test('the IF tile: one rule turns the bus on every yellow square', async ({ page }) => {
    await page.goto('/junior/code/#bus-yellow-means-turn');
    await expect(page.getByText('3 left', { exact: true })).toBeVisible();
    await play(page, ['On yellow, turn right', 'Forward', 'Five times', 'Forward', 'Two times']);
    await expect(page.getByText('Well done! The best way!')).toBeVisible({ timeout: 20_000 });
  });
});

test.describe('Junior patterns (step 6)', () => {
  const tap = (page: import('@playwright/test').Page, name: string) =>
    page.getByRole('group', { name: 'Blocks' }).getByRole('button', { name, exact: true }).click();

  test('copy a pattern, with no board', async ({ page }) => {
    await page.goto('/junior/code/#bee-copy-the-pattern');
    await expect(page.locator('.board')).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'The pattern' }).getByRole('img')).toHaveCount(4);
    for (const c of ['Go right', 'Go up', 'Go right']) await tap(page, c);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Not quite. Watch, then try again.')).toBeVisible();
    await tap(page, 'Go up');
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText("Yes, that's right!")).toBeVisible();
  });

  test('finish a pattern by filling the gaps', async ({ page }) => {
    await page.goto('/junior/code/#rhino-finish-the-pattern');
    const row = page.getByRole('list', { name: 'Your program' });
    await expect(row.getByRole('img', { name: 'Empty box' })).toHaveCount(2);
    await tap(page, 'Go down');
    await tap(page, 'Go right');
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText("Yes, that's right!")).toBeVisible();
  });

  test('find the odd one: tap the card that breaks the pattern', async ({ page }) => {
    await page.goto('/junior/code/#bus-find-the-odd-one');
    const strip = page.getByRole('list', { name: 'The pattern' });
    await strip.getByRole('button', { name: '6. Go down' }).click();
    await expect(page.getByText('Not quite. Watch, then try again.')).toBeVisible();
    await strip.getByRole('button', { name: '5. Go down' }).click();
    await expect(page.getByText("Yes, that's right!")).toBeVisible();
  });

  test('make your own pattern: the same cards again and again', async ({ page }) => {
    await page.goto('/junior/code/#bee-make-a-pattern');
    for (const c of ['Beep', 'Light', 'Beep']) await tap(page, c);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText('Not quite. Watch, then try again.')).toBeVisible();
    await tap(page, 'Light');
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText("Yes, that's right!")).toBeVisible();
    await page.goto('/junior/code/sheet/bee-copy-the-pattern/');
    await expect(page.getByRole('img', { name: 'The pattern' })).toBeVisible();
  });
});

test.describe('Junior for teachers (step 7a)', () => {
  test('the mission planner filters by grade, term and CAPS code', async ({ page }) => {
    await page.goto('/junior/code/');
    // Behind the grown-up gate (junior-tab JT-8): held, then the corner.
    await expect(page.getByRole('link', { name: 'For teachers' })).toHaveCount(0);
    await page.getByTestId('junior-gate').focus();
    await page.keyboard.down('Enter');
    await page.waitForTimeout(2300);
    await page.keyboard.up('Enter');
    await page.getByTestId('junior-corner').click();
    await expect(page).toHaveURL(/\/junior\/teacher\/$/);
    await expect(
      page.getByRole('heading', { name: 'Junior: for teachers', level: 1 })
    ).toBeVisible();
    const rows = page.locator('[data-mission]');
    const all = await rows.count();
    expect(all).toBeGreaterThan(20);
    await page.locator('select[name="grade"]').selectOption('0');
    await expect(rows.filter({ visible: true }).first()).toContainText('Bee to the flower');
    expect(await rows.filter({ visible: true }).count()).toBeLessThan(all);
    await page.getByLabel('CAPS codes').selectOption('C.6');
    await expect(rows.filter({ visible: true })).toHaveCount(1);
    await expect(rows.filter({ visible: true })).toContainText('Copy the pattern');
    await expect(
      page.getByRole('heading', { name: 'Pairs mode: how to run it', level: 2 })
    ).toBeVisible();
    await expect(page.locator('#pairs li')).toHaveCount(6);
    await page.getByLabel('Term').selectOption('4');
    await expect(page.getByText('No missions match.')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('the checklist and the rubrics print on A4, nicknames only', async ({ page }) => {
    const pdfPages = async () => {
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      return (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    };
    await page.goto('/junior/teacher/checklist/');
    await expect(page.getByRole('columnheader', { name: 'Nickname' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'C.7' })).toBeVisible();
    expect(await pdfPages()).toBe(1);
    await page.goto('/junior/teacher/rubrics/');
    for (const name of ['Problem solving (coding)', 'Pair programming', 'Cooperative learning'])
      await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
    expect(await pdfPages()).toBeLessThanOrEqual(2);
  });

  test('pairs mode says who is the robot, and to swap after each run', async ({ page }) => {
    await page.goto('/junior/code/#bee-to-flower');
    const pairs = page.getByRole('button', {
      name: 'Pairs: one is the robot, one is the programmer'
    });
    await pairs.click();
    await expect(pairs).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('One of you is the robot, one is the programmer.')).toBeVisible();
    // The teacher's guide to pairs mode is in the grown-ups' corner (junior-tab JT-8).
    await expect(
      page.locator('#junior-grown a', { hasText: 'How pairs mode works (for teachers)' })
    ).toHaveAttribute('href', '/junior/teacher/#pairs');
    await page
      .getByRole('group', { name: 'Blocks' })
      .getByRole('button', { name: 'Go down' })
      .click();
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByText(/Now swap: the robot becomes the programmer\./)).toBeVisible({
      timeout: 15_000
    });
  });

  test('a teacher records seen or not yet, kept on the phone while offline (step 7b)', async ({
    page
  }) => {
    const session = JSON.stringify({
      accessToken: 'a1',
      refreshToken: 'r1',
      expiresAt: 4102444800,
      userId: 'u1'
    });
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), session);
    const json = (body: unknown) => ({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
    const recorded: Record<string, unknown>[] = [];
    let offline = false;
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      switch (url.pathname) {
        case '/db/rest/v1/classes':
          return route.fulfill(json([{ id: 'c1', name: 'Grade R Bees' }]));
        case '/db/rest/v1/class_learners':
          return route.fulfill(
            json([
              { learner_id: 'l1', learners: { nickname: 'Thandi' } },
              { learner_id: 'l2', learners: { nickname: 'Rocket' } }
            ])
          );
        case '/db/rest/v1/junior_observations':
          return route.fulfill(
            json(
              recorded.map((r) => ({
                learner_id: r['p_learner'],
                seen: r['p_seen'],
                level: r['p_level'],
                observed_on: r['p_on']
              }))
            )
          );
        case '/db/rest/v1/rpc/record_observation':
          if (offline) return route.abort('internetdisconnected');
          recorded.push(route.request().postDataJSON() as Record<string, unknown>);
          return route.fulfill(json(null));
        default:
          return route.fulfill(json([]));
      }
    });
    await page.goto('/junior/teacher/');
    const form = page.locator('#observations');
    await form.getByLabel('Class').selectOption({ label: 'Grade R Bees' });
    await form.getByLabel('CAPS code').selectOption('C.1');
    const thandi = page.getByRole('group', { name: 'Thandi' });
    await thandi.getByLabel('Seen').check();
    await thandi.getByLabel('Level (optional)').selectOption('5');
    await page.getByRole('group', { name: 'Rocket' }).getByLabel('Not yet').check();
    // Offline: saved on the phone, sent when the connection returns.
    offline = true;
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(form.getByRole('status')).toContainText('2 saved on this phone');
    expect(recorded).toHaveLength(0);
    offline = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(form.getByRole('status')).toHaveText('Saved.');
    expect(recorded.map((r) => [r['p_learner'], r['p_code'], r['p_seen'], r['p_level']])).toEqual([
      ['l2', 'C.1', false, null],
      ['l1', 'C.1', true, 5]
    ]);
    await expect(thandi).toContainText('Last time: Seen (5)');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('a teacher records a picture check before and after a lesson (IR-5b)', async ({ page }) => {
    const session = JSON.stringify({
      accessToken: 'a1',
      refreshToken: 'r1',
      expiresAt: 4102444800,
      userId: 'u1'
    });
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), session);
    const json = (body: unknown) => ({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
    const recorded: Record<string, unknown>[] = [];
    let offline = false;
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      switch (url.pathname) {
        case '/db/rest/v1/classes':
          return route.fulfill(json([{ id: 'c1', name: 'Grade R Bees' }]));
        case '/db/rest/v1/class_learners':
          return route.fulfill(
            json([
              { learner_id: 'l1', learners: { nickname: 'Thandi' } },
              { learner_id: 'l2', learners: { nickname: 'Rocket' } }
            ])
          );
        case '/db/rest/v1/junior_checks':
          return route.fulfill(
            json(
              [...recorded].reverse().map((r) => ({
                learner_id: r['p_learner'],
                moment: r['p_moment'],
                score: r['p_score'],
                total: r['p_total']
              }))
            )
          );
        case '/db/rest/v1/rpc/record_junior_check':
          if (offline) return route.abort('internetdisconnected');
          recorded.push(route.request().postDataJSON() as Record<string, unknown>);
          return route.fulfill(json(null));
        default:
          return route.fulfill(json([]));
      }
    });
    // The lesson page lists the check's pictures and links to the recorder.
    await page.goto('/lessons/j-tap-01/');
    const check = page.getByRole('region', { name: 'Picture check, before and after' });
    await expect(check.getByRole('listitem')).toHaveCount(3);
    await check.getByRole('link', { name: 'Record the scores on the Junior teacher page' }).click();
    await expect(page).toHaveURL(/\/junior\/teacher\/#jcheck-title$/);

    const form = page.locator('#junior-checks');
    await form.getByLabel('Class').selectOption({ label: 'Grade R Bees' });
    await expect(form.getByLabel(/^Lesson/)).toHaveValue('j-tap-01');
    await form.getByLabel('Thandi').selectOption({ label: '1 of 3 right' });
    await form.getByLabel('Rocket').selectOption({ label: '2 of 3 right' });
    offline = true;
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(form.getByRole('status')).toContainText('2 saved on this phone');
    offline = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(form.getByRole('status')).toHaveText('Saved.');

    await form.getByLabel(/^When/).selectOption({ label: 'After the lesson' });
    await form.getByLabel('Thandi').selectOption({ label: '3 of 3 right' });
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(form.getByRole('status')).toHaveText('Saved.');
    expect(
      recorded.map((r) => [
        r['p_learner'],
        r['p_lesson'],
        r['p_moment'],
        r['p_score'],
        r['p_total']
      ])
    ).toEqual([
      ['l2', 'j-tap-01', 'before', 2, 3],
      ['l1', 'j-tap-01', 'before', 1, 3],
      ['l1', 'j-tap-01', 'after', 3, 3]
    ]);
    await expect(form).toContainText('Before the lesson: 1 · After the lesson: 3');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });
});

test.describe('Junior part cards (robot-parts-next §5)', () => {
  test('eight wordless cards play a sound, then say the part and where to find one', async ({
    page
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { rfaVoiceLog: unknown[] }).rfaVoiceLog = [];
    });
    await page.goto('/junior/code/');
    // Junior links to the cards' own page with a big picture link.
    await page.getByRole('link', { name: 'Robot parts' }).click();
    await expect(page).toHaveURL(/\/junior\/parts\/$/);
    const parts = page.getByRole('region', { name: 'Robot parts' });
    const cards = parts.getByRole('button');
    await expect(cards).toHaveCount(8);
    // No words on the cards themselves: only pictures, with spoken names for screen readers.
    await expect(cards.first()).toHaveText('');
    const lever = parts.getByRole('button', { name: 'Lever. A door handle is a lever.' });
    await lever.click();
    await expect(lever).toHaveAttribute('aria-pressed', 'true');
    // The sound plays first (a character turn), then the name is spoken (the helper).
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { rfaVoiceLog: { who: string; at: string }[] }).rfaVoiceLog.map(
            (e) => `${e.who} ${e.at}`
          )
        )
      )
      .toEqual(expect.arrayContaining(['character start', 'character end', 'helper start']));
    const log = await page.evaluate(
      () => (window as unknown as { rfaVoiceLog: { who: string; at: string }[] }).rfaVoiceLog
    );
    const firstHelper = log.findIndex((e) => e.who === 'helper');
    const characterEnd = log.findIndex((e) => e.who === 'character' && e.at === 'end');
    expect(characterEnd).toBeLessThan(firstHelper);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('with voice off for the school, part cards play their sound but say nothing (VO-c2)', async ({
    page
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { rfaVoiceLog: unknown[] }).rfaVoiceLog = [];
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id: 'L1', at: Date.now() }));
      localStorage.setItem(
        'rfa-modules:L1',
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
    await page.route('**/db/**', (route) => route.abort());
    await page.goto('/junior/parts/');
    const parts = page.getByRole('region', { name: 'Robot parts' });
    await parts.getByRole('button', { name: 'Lever. A door handle is a lever.' }).click();
    const log = () =>
      page.evaluate(() =>
        (window as unknown as { rfaVoiceLog: { who: string; at: string }[] }).rfaVoiceLog.map(
          (e) => `${e.who} ${e.at}`
        )
      );
    await expect.poll(log).toContain('character end');
    await page.waitForTimeout(800);
    expect(await log()).not.toContain('helper start');
  });

  test('show in Junior lessons on CAPS R.3, and not in others', async ({ page }) => {
    await page.goto('/lessons/j-build-01/');
    await expect(page.getByRole('region', { name: 'Robot parts' }).getByRole('button')).toHaveCount(
      8
    );
    await page.goto('/lessons/j-online-01/');
    await expect(page.getByRole('region', { name: 'Robot parts' })).toHaveCount(0);
  });
});

test('the picture guide points at each control with no words (GD-c5)', async ({ page }) => {
  await page.goto('/junior/code/');
  await page.getByTestId('junior-guide-open').click();
  const guide = page.getByTestId('junior-guide');
  await expect(guide).toBeVisible();
  await expect(page.getByTestId('junior-guide-finger')).toBeVisible();
  // No visible words: only the finger, the ring, dots and the arrow (the words are for screen
  // readers and the voice).
  const shown = await guide.evaluate((el) =>
    [...el.children]
      .filter((c) => !c.classList.contains('visually-hidden'))
      .map((c) => c.textContent ?? '')
      .join('')
  );
  expect(shown.trim()).toBe('');
  await expect(guide.locator('[aria-live]')).toContainText('mission');
  for (let i = 0; i < 4; i++) await page.getByTestId('junior-guide-next').click();
  await expect(guide.locator('[aria-live]')).toContainText('play');
  await page.getByTestId('junior-guide-next').click();
  await expect(guide).toHaveCount(0);
});
