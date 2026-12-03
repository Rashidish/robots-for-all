// Junior stories step 1 (spec docs/specs/junior-stories.md S-1, S-2) on a 360 px phone: a scene,
// characters with their own card rows, and ▶ playing every row at the same time. Found by their
// spoken names, as a child taps pictures without reading.
import { expect, test } from './fixtures';

const cards = (page: import('@playwright/test').Page) =>
  page.getByRole('group', { name: 'Blocks' });

test.describe('Junior stories (step 1)', () => {
  test('two characters act out a story together, and it works offline after a visit', async ({
    page,
    context
  }) => {
    await page.goto('/code/junior/');
    await page.getByRole('link', { name: /Stories/ }).click();
    await expect(page).toHaveURL(/\/code\/junior\/stories\/$/);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.reload();
    await context.setOffline(true);
    await page.reload();

    // Make your own: any scene and characters.
    await page.getByRole('button', { name: 'Make your own' }).click();
    // Scenes: six pictures, one chosen.
    const scenes = page.getByRole('group', { name: 'Scene' }).getByRole('button');
    await expect(scenes).toHaveCount(6);
    await page.getByRole('button', { name: 'City street' }).click();
    await expect(page.getByRole('button', { name: 'City street' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // A robot with two cards: right ×3, then speak.
    await page.getByRole('button', { name: 'Add a character' }).click();
    await expect(
      page.getByRole('group', { name: 'Add a character' }).getByRole('button')
    ).toHaveCount(12);
    await page.getByRole('button', { name: 'Robot' }).click();
    await cards(page).getByRole('button', { name: 'Go right', exact: true }).click();
    await cards(page).getByRole('button', { name: '×3 Three times', exact: true }).click();
    await cards(page).getByRole('button', { name: 'Speak', exact: true }).click();
    const robotRow = page.getByRole('list', { name: "Robot's cards" });
    await expect(robotRow.getByRole('button')).toHaveCount(2);
    await expect(robotRow.getByRole('button').first()).toHaveAccessibleName(
      /Go right, Three times/
    );

    // A girl: she chooses her skin colour and hair, then hides.
    await page.getByRole('button', { name: 'Add a character' }).click();
    await page.getByRole('button', { name: 'Girl' }).click();
    await page.getByRole('button', { name: 'Skin colour 4' }).click();
    await expect(page.getByRole('button', { name: 'Skin colour 4' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await cards(page).getByRole('button', { name: 'Hide', exact: true }).click();
    await expect(page.getByRole('img', { name: /City street\. Robot, Girl/ })).toBeVisible();

    // The robot's row is kept while the girl's is shown.
    await page
      .getByRole('group', { name: 'Characters' })
      .getByRole('button', { name: 'Robot' })
      .click();
    await expect(robotRow.getByRole('button')).toHaveCount(2);

    await page.getByRole('button', { name: 'Play the story' }).click();
    await expect(page.getByRole('status')).toHaveText('The end!', { timeout: 15_000 });
    await context.setOffline(false);

    // Up to four characters.
    for (const who of ['Dog', 'Bee']) {
      await page.getByRole('button', { name: 'Add a character' }).click();
      await page.getByRole('button', { name: who }).click();
    }
    await expect(page.getByRole('button', { name: 'Add a character' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Take this character away' }).click();
    await expect(page.getByRole('button', { name: 'Add a character' })).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('Retell: the strip is checked in order, with stars for the fewest cards (step 2)', async ({
    page
  }) => {
    await page.goto('/code/junior/stories/');
    await expect(page.getByRole('button', { name: 'Retell a story' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(
      page.getByRole('group', { name: 'Choose a story' }).getByRole('button')
    ).toHaveCount(8);
    await page.getByRole('button', { name: /^5\. Robot tidies the classroom$/ }).click();
    const strip = page.getByRole('list', { name: 'What happens' });
    await expect(strip.getByRole('listitem')).toHaveCount(3);
    await expect(strip.getByRole('listitem').nth(1)).toHaveAccessibleName(
      '2. Robot: goes to the bin'
    );
    // Only the story's own scene; no adding or taking away characters.
    await expect(page.getByRole('group', { name: 'Scene' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add a character' })).toHaveCount(0);

    // The girl cheers too early: not yet, picture 3.
    const cards = page.getByRole('group', { name: 'Blocks' });
    const tap = (name: string) => cards.getByRole('button', { name, exact: true }).click();
    await tap('Go right');
    await tap('×5 Five times');
    const characters = page.getByRole('group', { name: 'Characters' });
    await characters.getByRole('button', { name: 'Girl' }).click();
    await tap('Speak');
    await page.getByRole('button', { name: 'Play the story' }).click();
    await expect(page.getByRole('status')).toHaveText('Not yet. Look at picture 3 and try again.', {
      timeout: 15_000
    });

    // She waits five, then cheers: told with the fewest cards.
    await page.getByRole('button', { name: 'Take away the last card' }).click();
    await tap('Wait');
    await tap('×5 Five times');
    await tap('Speak');
    await page.getByRole('button', { name: 'Play the story' }).click();
    await expect(page.getByRole('status')).toHaveText(
      'Well done! You told the story with the fewest cards.',
      { timeout: 15_000 }
    );
    await expect(
      page.getByRole('button', { name: /^5\. Robot tidies the classroom, 2 stars$/ })
    ).toBeVisible();

    // My morning can be told in three scenes.
    await page.getByRole('button', { name: /^3\. My morning/ }).click();
    await expect(page.getByRole('group', { name: 'Scene' }).getByRole('button')).toHaveCount(3);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('Retell shows numbered flags on the stage where the strip says to go (S-11)', async ({
    page
  }) => {
    await page.goto('/code/junior/stories/');
    // Story 1: the bird flies to the rhino (picture 1), sings, and the rhino goes to the waterhole (3).
    await page.getByRole('button', { name: /^1\. / }).click();
    const stage = page.locator('svg.stage');
    const flags = stage.locator('[data-flag]');
    await expect(flags).toHaveCount(2);
    await expect(stage.locator('[data-flag="1"]')).toBeVisible();
    await expect(stage.locator('[data-flag="3"]')).toBeVisible();
    await expect(stage.locator('[data-flag].reached')).toHaveCount(0);
    await expect(stage).toHaveAttribute('aria-label', /Flag 1: Bird goes here\./);
    await expect(stage).toHaveAttribute('aria-label', /Flag 3: Rhino goes here/);
    // The waterhole picture is the place's own picture, cut from the scene.
    const strip = page.getByRole('list', { name: 'What happens' });
    await expect(strip.getByRole('listitem').nth(2).locator('svg svg')).toHaveCount(1);

    const cards = page.getByRole('group', { name: 'Blocks' });
    const tap = (name: string) => cards.getByRole('button', { name, exact: true }).click();
    const characters = page.getByRole('group', { name: 'Characters' });
    await characters.getByRole('button', { name: 'Rhino' }).click();
    await tap('Go right');
    await tap('×5 Five times');
    await characters.getByRole('button', { name: 'Bird' }).click();
    await tap('Go down');
    await tap('×2 Two times');
    await tap('Speak');
    await page.getByRole('button', { name: 'Play the story' }).click();
    await expect(page.getByRole('status')).toHaveText(/Well done/, { timeout: 15_000 });
    await expect(stage.locator('[data-flag].reached')).toHaveCount(2);
    await expect(stage).toHaveAttribute('aria-label', /Flag 1: Bird goes here\. Reached\./);

    // Make your own has no flags.
    await page.getByRole('button', { name: 'Make your own' }).click();
    await expect(flags).toHaveCount(0);
  });

  test('one voice at a time: "Not yet" waits until the character has finished (S-10)', async ({
    page
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { rfaVoiceLog: unknown[] }).rfaVoiceLog = [];
    });
    await page.goto('/code/junior/stories/');
    await page.getByRole('button', { name: /^5\. Robot tidies the classroom$/ }).click();
    const cards = page.getByRole('group', { name: 'Blocks' });
    const tap = (name: string) => cards.getByRole('button', { name, exact: true }).click();
    await tap('Go right');
    await tap('×5 Five times');
    await page
      .getByRole('group', { name: 'Characters' })
      .getByRole('button', { name: 'Girl' })
      .click();
    // The girl speaks on the very first step, then the story ends: "Not yet" comes right after.
    await tap('Speak');
    await page.evaluate(() => {
      (window as unknown as { rfaVoiceLog: unknown[] }).rfaVoiceLog.length = 0;
    });
    await page.getByRole('button', { name: 'Play the story' }).click();
    await expect(page.getByRole('status')).toHaveText(/^Not yet\./, { timeout: 15_000 });
    type E = { who: 'helper' | 'character'; at: 'start' | 'end'; t: number };
    const log = () =>
      page.evaluate(() => (window as unknown as { rfaVoiceLog: E[] }).rfaVoiceLog.slice());
    // Wait until the "Not yet" message has started talking: the only one, since ▶ never speaks.
    await expect
      .poll(
        async () => (await log()).filter((e) => e.who === 'helper' && e.at === 'start').length,
        {
          timeout: 15_000
        }
      )
      .toBeGreaterThan(0);
    const events = await log();
    let helper = 0;
    let character = 0;
    for (const e of events) {
      if (e.who === 'helper') helper += e.at === 'start' ? 1 : -1;
      else character += e.at === 'start' ? 1 : -1;
      expect(helper > 0 && character > 0, 'a helper and a character sounded at once').toBe(false);
    }
    // The last helper message ("Not yet") started at least the pause after the last character.
    const lastCharacterEnd = Math.max(
      ...events.filter((e) => e.who === 'character' && e.at === 'end').map((e) => e.t)
    );
    const lastHelperStart = Math.max(
      ...events.filter((e) => e.who === 'helper' && e.at === 'start').map((e) => e.t)
    );
    expect(lastHelperStart - lastCharacterEnd).toBeGreaterThanOrEqual(450);
  });

  test('Make your own: saved on the phone, reopened offline, changed and taken away (step 3)', async ({
    page,
    context
  }) => {
    await page.goto('/code/junior/stories/');
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.reload();
    await page.getByRole('button', { name: 'Make your own' }).click();
    await expect(page.getByText('Your saved stories will be here.')).toBeVisible();
    await page.getByRole('button', { name: 'Garden with flowers' }).click();
    await page.getByRole('button', { name: 'Add a character' }).click();
    await page.getByRole('button', { name: 'Bee' }).click();
    const cards = page.getByRole('group', { name: 'Blocks' });
    await cards.getByRole('button', { name: 'Go down', exact: true }).click();
    await cards.getByRole('button', { name: 'Jump', exact: true }).click();
    await page.getByRole('button', { name: 'Save my story' }).click();
    await expect(page.getByRole('status')).toHaveText('Saved on this phone.');
    const shelf = page.getByRole('list', { name: 'My stories' });
    await expect(shelf.getByRole('button', { name: 'My story 1', exact: true })).toBeVisible();

    // A new story, then back to the saved one with no connection.
    await page.getByRole('button', { name: 'Start a new story' }).click();
    await expect(page.getByText('Add a character, then give it cards.')).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('button', { name: 'Make your own' }).click();
    await shelf.getByRole('button', { name: 'My story 1', exact: true }).click();
    const row = page.getByRole('list', { name: "Bee's cards" });
    await expect(row.getByRole('button')).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Garden with flowers' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    // Changing it saves over the same story.
    await cards.getByRole('button', { name: 'Speak', exact: true }).click();
    await page.getByRole('button', { name: 'Save my story' }).click();
    await expect(shelf.getByRole('listitem')).toHaveCount(1);
    await context.setOffline(false);

    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Take my story 1 away' }).click();
    await expect(page.getByText('Your saved stories will be here.')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('Big screen: bigger cards, and the stage beside them on a projector (step 6)', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/code/junior/stories/');
    const card = page.getByRole('group', { name: 'Blocks' }).getByRole('button').first();
    const before = (await card.boundingBox())?.width ?? 0;
    const big = page.getByRole('button', { name: 'Big screen' });
    await big.click();
    await expect(big).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await card.boundingBox())?.width ?? 0).toBeGreaterThan(before);
    const stage = await page.getByRole('img', { name: /^The story/ }).boundingBox();
    const palette = await page.getByRole('group', { name: 'Blocks' }).boundingBox();
    expect((stage?.x ?? 0) + (stage?.width ?? 0)).toBeLessThanOrEqual(palette?.x ?? 0);
    await big.click();
    await expect(big).toHaveAttribute('aria-pressed', 'false');
  });

  test('works with the keyboard alone (step 6)', async ({ page }) => {
    await page.goto('/code/junior/stories/');
    await page.getByRole('button', { name: /^5\. Robot tidies/ }).focus();
    await page.keyboard.press('Enter');
    await page
      .getByRole('group', { name: 'Blocks' })
      .getByRole('button', { name: 'Go right', exact: true })
      .focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await expect(page.getByRole('list', { name: "Robot's cards" }).getByRole('button')).toHaveCount(
      2
    );
    await page.getByRole('button', { name: 'Play the story' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText(/^Not yet\./, { timeout: 15_000 });
  });
  test('layout: the control bar is under the stage, the microphone under the cards (step 6e)', async ({
    page
  }) => {
    await page.goto('/code/junior/stories/');
    await page.getByRole('button', { name: 'Make your own' }).click();
    await page.getByRole('button', { name: 'Add a character' }).click();
    await page.getByRole('button', { name: 'Robot' }).click();
    const parts = {
      stage: page.locator('svg.stage'),
      play: page.getByRole('button', { name: 'Play the story' }),
      cast: page.getByRole('group', { name: 'Characters' }),
      blocks: page.getByRole('button', { name: '×5 Five times', exact: true }),
      mic: page.getByRole('button', { name: /^Record a line/ })
    };
    // Top to bottom: stage, control bar, Characters, cards (×5 last), microphone.
    const tops: number[] = [];
    for (const l of Object.values(parts)) tops.push((await l.boundingBox())?.y ?? -1);
    expect(tops.every((y, i) => i === 0 || y > (tops[i - 1] ?? 0))).toBe(true);

    // After ▶ the stage and the control bar are both on screen.
    await parts.play.click();
    await expect(parts.stage).toBeInViewport();
    await expect(parts.play).toBeInViewport();

    // After tapping a character, the microphone is there under the cards.
    await parts.cast.getByRole('button', { name: 'Robot' }).click({ timeout: 15_000 });
    await parts.mic.scrollIntoViewIfNeeded();
    await expect(parts.mic).toBeInViewport();
    // The tab order follows the page: ▶ comes before the first character.
    const order = await page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>('button')];
      const at = (label: string) => all.findIndex((b) => b.getAttribute('aria-label') === label);
      return [at('Play the story'), at('Robot')];
    });
    expect(order[0]).toBeLessThan(order[1] ?? -1);
  });
});
