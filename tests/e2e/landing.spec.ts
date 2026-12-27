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
    // The hero card: step 1's poster until the player (LP-b).
    const card = page.getByRole('article', { name: 'Cut it from cardboard' });
    await expect(card).toContainText('One robot, start to finish');
    await expect(card).toContainText('Step 1 of 7');
    await expect(card.getByRole('img')).toHaveAttribute('src', '/video/home/step-1.jpg');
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
