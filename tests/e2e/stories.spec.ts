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
    await cards(page).getByRole('button', { name: 'Three times', exact: true }).click();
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
});
