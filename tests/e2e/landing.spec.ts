// The landing page redesign (LP-a; spec docs/specs/landing-redesign.md, hand-off
// docs/design/landing-page.md §3) on the drafts preview: every block in order at 360 px and
// 1280 px, the hero stage header, the sample badges, no sideways scroll and no axe findings.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

for (const width of [360, 1280]) {
  test(`the landing page shows every block at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await expect(page.locator('.hero .chip')).toHaveText('Free to register');
    await expect(page.getByRole('link', { name: 'Start free' }).first()).toHaveAttribute(
      'href',
      '/lessons/'
    );
    // The hero card opens on step 1 with its poster (LP-3, LP-7).
    const card = page.getByRole('article', { name: 'One robot, start to finish' });
    await expect(card).toContainText('Step 1 of 7');
    await expect(card.getByRole('heading', { name: 'Cut it from cardboard' })).toBeVisible();
    await expect(card.locator('img[data-poster]')).toHaveAttribute('src', '/video/home/1-cut.jpg');
    const band = page.getByRole('region', { name: 'Made for learners everywhere' });
    for (const name of ['Low-cost phones', 'Works offline', 'Very little data', 'Built for CAPS']) {
      await expect(band.getByText(name)).toBeVisible();
    }
    const tools = page.getByRole('region', { name: 'Real tools, built for any phone' });
    await expect(tools.getByRole('link', { name: /^Code editor/ })).toHaveAttribute(
      'href',
      '/code/'
    );
    // The badges are a sample in the hand-off's order (LP-9): five earned, one next, one coming.
    const badges = page.getByRole('list', { name: "An example of a learner's badges" });
    await expect(badges.locator('li')).toHaveCount(7);
    await expect(badges.locator('li.earned')).toHaveCount(5);
    await expect(badges.locator('li').nth(5)).toContainText('Next');
    await expect(badges.locator('li').nth(6)).toContainText('Coming up');
    const doors = page.getByRole('region', { name: 'Who are you?' });
    await expect(doors.getByRole('heading', { level: 3 })).toHaveText([
      'Build, code and earn badges',
      'Learn together at home',
      'Teach CAPS Coding and Robotics'
    ]);
    await expect(page.getByRole('region', { name: 'For schools and teachers' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'For families and clubs' })).toBeVisible();
    const stairs = page.getByRole('region', {
      name: 'From cardboard to innovation, one step at a time'
    });
    await expect(stairs.locator('.levels li')).toHaveCount(5);
    await expect(
      page.getByRole('heading', { name: 'Start free. Take your first step today.' })
    ).toBeVisible();
    // The stage header's short menu shows only on a wide screen.
    const places = page.getByRole('navigation', { name: 'Places on the site' });
    if (width >= 1280) await expect(places.getByRole('link', { name: 'Lessons' })).toBeVisible();
    else await expect(places).toBeHidden();
    const overflow = await page.evaluate((w) => document.documentElement.scrollWidth > w, width);
    expect(overflow).toBe(false);
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
  });
}

// The hero card player (LP-3 to LP-8).
test.describe('the hero card player', () => {
  test('tabs, back and next move through the seven steps and light the badges', async ({
    page
  }) => {
    await page.goto('/');
    const card = page.getByRole('article', { name: 'One robot, start to finish' });
    await expect(card.getByRole('button', { name: 'Pause' })).toBeVisible();
    await card.getByRole('button', { name: 'Next' }).click();
    await expect(card).toContainText('Step 2 of 7');
    await expect(card.getByRole('heading', { name: 'Put it together' })).toBeVisible();
    await expect(card.getByRole('heading', { name: 'Cut it from cardboard' })).toBeHidden();
    // Choosing a step stops autoplay for good: the control now offers Play.
    await expect(card.getByRole('button', { name: 'Play' })).toBeVisible();
    await card.getByRole('button', { name: 'Step 6: Teach' }).click();
    await expect(card.getByRole('heading', { name: 'Teach it with AI' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Step 6: Teach' })).toHaveAttribute(
      'aria-current',
      'step'
    );
    await expect(card.locator('[data-badge].lit')).toHaveCount(6);
    await card.getByRole('button', { name: 'Back' }).click();
    await expect(card).toContainText('Step 5 of 7');
    await card.getByRole('button', { name: 'Step 1: Cut' }).click();
    await card.getByRole('button', { name: 'Back' }).click();
    await expect(card.getByRole('heading', { name: 'Take it to an event' })).toBeVisible();
    await expect(card.locator('[data-badge].lit')).toHaveCount(7);
    // A chosen step plays its loop (LP-c's files), showing the bottom of the frame so the gold
    // label filmed into its top left is hidden (owner decision, 2026-12-27).
    const video = card.locator('video[data-video]');
    await expect(video).toBeVisible();
    await expect(video).toHaveAttribute('src', '/video/home/7-compete.mp4');
    await expect(video).toHaveCSS('object-position', '50% 100%');
    await expect(card.locator('[data-blank]')).toBeHidden();
  });

  test('autoplay moves on by itself until Pause, then stays put', async ({ page }) => {
    // On a phone that can't play the loops, each step shows its poster for six seconds.
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.canPlayType = () => '';
    });
    await page.clock.install();
    await page.goto('/');
    const card = page.getByRole('article', { name: 'One robot, start to finish' });
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveAttribute('data-seen', '');
    await page.clock.runFor(6500);
    await expect(card).toContainText('Step 2 of 7');
    await expect(card.locator('img[data-poster]')).toHaveAttribute(
      'src',
      '/video/home/2-build.jpg'
    );
    await card.getByRole('button', { name: 'Pause' }).click();
    await expect(card.getByRole('button', { name: 'Play' })).toBeVisible();
    await page.clock.runFor(20000);
    await expect(card).toContainText('Step 2 of 7');
    await card.getByRole('button', { name: 'Play' }).click();
    await expect(card).toContainText('Step 3 of 7');
  });

  test('with reduced motion nothing moves until a step is chosen', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await page.goto('/');
    const card = page.getByRole('article', { name: 'One robot, start to finish' });
    await expect(card.getByRole('button', { name: 'Play' })).toBeVisible();
    await page.clock.runFor(20000);
    await expect(card).toContainText('Step 1 of 7');
    await expect(card.locator('video')).toBeHidden();
  });
});

// LP-10: the featured makers strip waits for the lawyer (§3.22): with home_featured_makers off it
// isn't in the page at all.
test('the featured makers strip is not in the page while its switch is off', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#badges-title')).toBeVisible();
  await expect(page.getByText('Featured makers appear in our monthly newsletter')).toHaveCount(0);
  await expect(page.locator('img[src="/badges/featured-maker.svg"]')).toHaveCount(0);
});
