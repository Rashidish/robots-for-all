// Code editor redesign, Slice 1 (spec docs/specs/code-editor-redesign.md, CE-R1), on a 360 px
// phone: a full-screen tool with no site chrome, the toolbar, the gold Run always in view, the
// robot world that slides up on Run with the simulator loaded only then, the drawer bar of block
// categories, and the More sheet with the page's other controls.
import { expect, openMore, test } from './fixtures';

test.describe('code editor redesign (CE-R1)', () => {
  test('is a full-screen tool: toolbar, workspace, Run and the drawer bar, no site chrome', async ({
    page
  }) => {
    await page.goto('/code/');
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    // CE-1: no logo bar, banner, footer or bottom menu.
    await expect(page.locator('header.site-header, footer.site-footer, nav.bottom')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Code editor' })).toBeAttached();
    // CE-2: back, the program's name, saved, More.
    await expect(page.getByRole('link', { name: 'Back' })).toBeVisible();
    await expect(page.getByLabel('Program name')).toHaveValue(/.+/);
    await expect(page.getByText('Saved on this phone')).toBeVisible();
    // CE-5: the gold Run, Undo and Redo, all on the first screen.
    const run = page.getByTestId('run-gold');
    await expect(run).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Redo' })).toBeInViewport();
    // No sideways scrolling at 360 px, and the page itself doesn't scroll.
    const size = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      screen: window.innerHeight
    }));
    expect(size.width).toBeLessThanOrEqual(360);
    expect(size.height).toBeLessThanOrEqual(size.screen + 1);
  });

  test('the simulator loads on the first Run, in the robot world sheet', async ({ page }) => {
    await page.goto('/code/');
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    // CE-13: nothing of the simulator before Run.
    await expect(page.locator('iframe[src*="/simulator/"]')).toHaveCount(0);
    await page.getByTestId('run-gold').click();
    const sheet = page.locator('dialog.robot-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('heading', { name: /Your program/ })).toBeVisible();
    await expect(sheet.locator('iframe[src*="/simulator/"]')).toHaveCount(1);
    // ⌄ Blocks goes back to the workspace; Esc closes too.
    await sheet.getByRole('button', { name: /Blocks/ }).click();
    await expect(sheet).toBeHidden();
    await page.keyboard.press('Control+Enter');
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });

  test('a category chip opens its blocks; Show all shows every block', async ({ page }) => {
    await page.goto('/code/');
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    await page.locator('.chip', { hasText: 'Basic' }).click();
    await expect(page.getByText('Basic blocks')).toBeVisible();
    await expect(
      page.locator('.blocklyFlyout .blocklyText', { hasText: 'show icon' })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Show all' }).click();
    await expect(page.getByText('All blocks')).toBeVisible();
    await expect(
      page.locator('.blocklyFlyout .blocklyText', { hasText: 'radio send number' })
    ).toBeAttached();
    await page.locator('.drawer-head').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByTestId('run-gold')).toBeVisible();
  });

  test('More holds the page’s other controls and closes on its background', async ({ page }) => {
    await page.goto('/code/');
    await expect(page.locator('.blocklySvg').first()).toBeVisible();
    const more = await openMore(page);
    for (const name of [
      'My programs',
      'Rename this program',
      'Download .hex',
      'Robot world',
      'Sensors and motors',
      'Test sound',
      'Add a second micro:bit'
    ])
      await expect(more.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible();
    await expect(more.getByRole('link', { name: /^Junior/ })).toBeVisible();
    await expect(more.getByLabel(/Talk to my other tab/)).toBeAttached();
    await expect(more.getByText('About the code editor')).toBeAttached();
    // A tap on the dimmed background (above the sheet) closes it.
    await page.mouse.click(180, 20);
    await expect(more).toBeHidden();
    // My programs opens from More.
    await openMore(page);
    await page.getByRole('button', { name: /^My programs/ }).click();
    await expect(page.getByRole('heading', { name: 'My programs' })).toBeVisible();
  });
});
