import { expect, test } from './fixtures';

// Lessons as build tickets (all pages revamp APR-13) and the lesson's compact ticket with the slim
// header's step and gold Next (APR-14), on a 360 px phone.

test("Lessons: the header, level chips, Start here and every lesson as the kit's ticket (v1.1)", async ({
  page
}) => {
  await page.goto('/lessons/');
  await expect(page.getByTestId('header-title')).toHaveText('Build it. Code it. Test it.');
  await expect(page.locator('.head-label')).toHaveText('Lessons');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lessons');
  const tickets = page.locator('#for-school a.lesson-ticket');
  expect(await tickets.count()).toBeGreaterThan(5);
  expect(await tickets.count()).toBe(await page.locator('#for-school [data-lesson]').count());
  const first = tickets.first();
  await expect(first.locator('.rfa-ticket__kind')).toHaveText(/^Build ticket · /);
  // No journey yet: the level in capitals, never the title (docs/design/revamp README §1).
  const journey = (await first.locator('.rfa-ticket__journey').textContent()) ?? '';
  expect(journey).toMatch(/^(EXPLORER|BUILDER|MAKER|INNOVATOR|ENTREPRENEUR)$/);
  await expect(first.locator('.rfa-ticket__facts dt')).toHaveText(['Level', 'Time']);
  await expect(first.locator('.rfa-ticket__steps span')).toHaveText([
    'Predict',
    'Run',
    'Investigate',
    'Modify',
    'Make'
  ]);
  await expect(first.locator('.rfa-ticket__title')).toHaveCSS('font-weight', '800');
  await expect(first.locator('.rfa-ticket__journey')).toHaveCSS('font-size', '26px');
  await expect(first.locator('.rfa-ticket__go')).toHaveCSS('width', '44px');
  await expect(first.locator('.line-art')).toHaveCount(1);
  await expect(first.locator('.line-art')).toHaveAttribute('data-draw', /^(wait|play|done)$/);
  await expect(first).toHaveAttribute('href', /^\/lessons\/[a-z0-9-]+\/$/);
  // The chips scroll sideways, not the page.
  const chips = page.getByRole('navigation', { name: 'Lessons by level' });
  await expect(chips.getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  // A level chip opens For You at its level.
  const chip = chips.getByRole('link').nth(1);
  const level = (await chip.getAttribute('href')) ?? '';
  await chip.click();
  await expect(page.getByTestId('for-you')).toBeVisible();
  await expect(page.locator(level)).toBeInViewport();
  await expect(chip).toHaveAttribute('aria-current', 'true');
});

test('Start here opens For You and the start quiz (APR-13)', async ({ page }) => {
  await page.goto('/lessons/');
  const strip = page.getByTestId('start-here');
  await expect(strip).toContainText('Not sure where to begin?');
  await strip.click();
  await expect(page.getByTestId('for-you')).toBeVisible();
  await expect(page.getByTestId('start-open')).toBeFocused();
});

test("a lesson: the kit's ticket, then the slim bar with the step and Next (APR-14)", async ({
  page
}) => {
  await page.goto('/lessons/p1-crank-01/');
  const ticket = page.getByTestId('lesson-ticket');
  await expect(ticket).toBeVisible();
  await expect(ticket.locator('.rfa-ticket__kind')).toHaveText(/^Build ticket · /);
  const height = (await ticket.locator('.rfa-ticket__head').boundingBox())?.height ?? 0;
  // "About 150 px" (spec §3.4); fonts differ a little from phone to phone.
  expect(height).toBeLessThanOrEqual(160);
  const next = page.getByTestId('header-next');
  await expect(next).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 1200));
  await expect(next).toBeVisible();
  await expect(next).toHaveAttribute('href', '#predict');
  await next.click();
  await expect(page.locator('.head-step')).toHaveText('Predict');
  await expect(next).toHaveAttribute('href', '#run');
  // Nothing hides behind the header: the step's heading sits below it.
  const top = (await page.locator('#predict').boundingBox())?.y ?? 0;
  expect(top).toBeGreaterThanOrEqual(56);
});

test('the ticket art draws in as it comes into view, once a session (owner review 2)', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/lessons/');
  const art = page.locator('#for-school a.lesson-ticket .line-art').nth(2);
  await expect(art).toHaveAttribute('data-draw', 'wait');
  await art.scrollIntoViewIfNeeded();
  await expect(art).toHaveAttribute('data-draw', 'play');
  // No style attributes (the content security policy allows none).
  await expect(art).not.toHaveAttribute('style', /./);
  await page.reload();
  await expect(art).toHaveAttribute('data-draw', 'done');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the ticket art is finished (owner review 2)', async ({ page }) => {
    await page.goto('/lessons/p1-crank-01/');
    const art = page.getByTestId('lesson-ticket').locator('.line-art');
    await expect(art).toHaveAttribute('data-draw', 'done');
    await expect(art.locator('path').first()).toHaveCSS('stroke-dashoffset', '0px');
  });
});
