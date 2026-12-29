// The visitor Home (all pages revamp APR-11, in place of the landing page's layout, LP-a) and the
// signed-in Home (APR-12) on the drafts preview: every block in order at 360 px and 1280 px, the
// video hero, the explainers' cross, five doors, the staircase, no sideways scroll, no axe findings.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

for (const width of [360, 1280]) {
  test(`the visitor Home shows every block at ${String(width)} px (APR-11)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    // The video hero under the slim topbar floating over it (docs/design/revamp B1).
    const video = page.getByTestId('home-video');
    await expect(video.locator('img[data-poster]')).toHaveAttribute(
      'src',
      '/video/home/1-cut.webp'
    );
    await expect(video.locator('[data-chip-caption]')).toHaveText(/^\d · /);
    expect((await video.boundingBox())?.y).toBe(0);
    expect((await page.getByTestId('site-header').boundingBox())?.height).toBe(56);
    await expect(
      page.getByTestId('site-header').getByRole('link', { name: 'Sign in' })
    ).toBeVisible();
    await expect(page.locator('.rfa-hero__pill')).toHaveText('Free to register');
    await expect(page.getByRole('link', { name: 'Start free' }).first()).toHaveAttribute(
      'href',
      '/account/'
    );
    await expect(page.getByRole('link', { name: 'See the lessons' })).toHaveAttribute(
      'href',
      '/lessons/'
    );
    const band = page.getByRole('list', { name: 'Made for learners everywhere' });
    for (const name of ['Low-cost phones', 'Works offline', 'Very little data', 'Built for CAPS']) {
      await expect(band.getByText(name)).toBeVisible();
    }
    const tools = page.getByRole('region', { name: 'Real tools, built for any phone' });
    await expect(tools.getByRole('link', { name: /^Code editor/ })).toHaveAttribute(
      'href',
      '/code/'
    );
    // Two tools across on a phone, and the Junior door under them (owner, 2026-12-29).
    if (width === 360) {
      const cards = tools.locator('.tools li');
      const [one, two, three] = await Promise.all(
        [0, 1, 2].map(
          async (i) => (await cards.nth(i).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
        )
      );
      expect(two.y).toBe(one.y);
      expect(two.x).toBeGreaterThan(one.x + one.width);
      expect(three.y).toBeGreaterThan(one.y);
      const toolsBottom = (await tools.boundingBox()) ?? { y: 0, height: 0 };
      const door = (await page.getByTestId('junior-door').boundingBox()) ?? { y: -1 };
      expect(door.y).toBeGreaterThanOrEqual(toolsBottom.y + toolsBottom.height);
    }
    // The badges are a sample in the hand-off's order (LP-9): five earned, one next, one coming.
    const badges = page.getByRole('list', { name: "An example of a learner's badges" });
    await expect(badges.locator('li')).toHaveCount(7);
    await expect(badges.locator('li.earned')).toHaveCount(5);
    await expect(badges.locator('li').nth(5)).toContainText('Next');
    await expect(badges.locator('li').nth(6)).toContainText('Coming up');
    // Five doors, the same card each.
    const doors = page.getByRole('region', { name: 'Who are you?' });
    await expect(doors.getByRole('heading', { level: 3 })).toHaveText([
      'Build, code and earn badges',
      'Learn together at home',
      'Teach CAPS Coding and Robotics',
      'Run an event or club',
      'Fund learners and see the impact'
    ]);
    // Two doors across on a phone, the odd fifth one the full width (owner, 2026-12-29).
    if (width === 360) {
      const cards = doors.locator('.doors li');
      const [one, two, five] = await Promise.all(
        [0, 1, 4].map(
          async (i) => (await cards.nth(i).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
        )
      );
      expect(two.y).toBe(one.y);
      expect(five.width).toBeGreaterThan(one.width * 1.8);
    }
    await expect(doors.getByRole('link', { name: /I am a foundation/ })).toHaveAttribute(
      'href',
      '/for-foundations/'
    );
    await expect(doors.getByRole('link', { name: /Run an event/ })).toHaveAttribute(
      'href',
      '/competitions/'
    );
    const stairs = page.getByRole('region', {
      name: 'From cardboard to innovation, one step at a time'
    });
    await expect(stairs.locator('.rfa-stairs__names li')).toHaveCount(5);
    await expect(
      page.getByRole('heading', { name: 'Start free. Take your first step today.' })
    ).toBeVisible();
    const overflow = await page.evaluate((w) => document.documentElement.scrollWidth > w, width);
    expect(overflow).toBe(false);
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
  });
}

test('the four explainers are divided by cross lines, no text cut off (v1.1 B1)', async ({
  page
}) => {
  await page.goto('/');
  const items = page.locator('.rfa-explainers > li');
  await expect(items.nth(0)).toHaveCSS('border-right-style', 'solid');
  await expect(items.nth(0)).toHaveCSS('border-bottom-style', 'solid');
  await expect(items.nth(3)).toHaveCSS('border-right-style', 'none');
  for (const el of await items.all()) {
    const cut = await el.evaluate((li) => li.scrollWidth > li.clientWidth);
    expect(cut).toBe(false);
  }
});

test.describe('the video hero (APR-11)', () => {
  test('plays the loops after the page loads, and Pause stops them', async ({ page }) => {
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.canPlayType = () => 'probably';
      HTMLMediaElement.prototype.play = function () {
        return Promise.resolve();
      };
    });
    await page.goto('/');
    const hero = page.getByTestId('home-video');
    const video = hero.locator('video[data-video]');
    await expect(video).toHaveAttribute('src', '/video/home/1-cut.mp4');
    await expect(video).toHaveAttribute('muted', '');
    await video.evaluate((v) => v.dispatchEvent(new Event('ended')));
    await expect(video).toHaveAttribute('src', '/video/home/2-build.mp4');
    await expect(hero.locator('[data-chip-caption]')).toHaveText('2 · Put it together');
    await hero.getByRole('button', { name: 'Pause' }).click();
    await expect(hero.getByRole('button', { name: 'Play' })).toBeVisible();
    await video.evaluate((v) => v.dispatchEvent(new Event('ended')));
    await expect(video).toHaveAttribute('src', '/video/home/2-build.mp4');
  });

  test('reduce motion and lite mode keep to the poster', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.waitForTimeout(800);
    const hero = page.getByTestId('home-video');
    await expect(hero.locator('video')).toBeHidden();
    await expect(hero.locator('video')).not.toHaveAttribute('src', /mp4/);
    await expect(hero.locator('img[data-poster]')).toBeVisible();

    const lite = await page.context().newPage();
    await lite.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', {
        value: { saveData: true },
        configurable: true
      });
    });
    await lite.goto('/');
    await lite.waitForTimeout(800);
    await expect(lite.getByTestId('home-video').locator('video')).toBeHidden();
  });
});

test('the staircase plays once in view, and is finished with reduce motion (APR-11)', async ({
  page
}) => {
  await page.goto('/');
  const stairs = page.getByTestId('stairs');
  await expect(stairs).toHaveClass(/is-waiting/);
  await stairs.scrollIntoViewIfNeeded();
  await expect(stairs).toHaveClass(/is-playing/);
  // The kit's timings (docs/design/revamp B2): the star pops at 5.5 s.
  await expect(stairs.locator('.rfa-stairs__star')).toHaveCSS('animation-delay', '5.5s');

  const still = await page.context().newPage();
  await still.emulateMedia({ reducedMotion: 'reduce' });
  await still.goto('/');
  const done = still.getByTestId('stairs');
  await expect(done).not.toHaveClass(/is-waiting|is-playing/);
  await expect(done.locator('.rfa-stairs__mpho')).toHaveCSS('opacity', '1');
});

test('a learner signed in on this phone gets their own Home (APR-12)', async ({ page }) => {
  const id = '00000000-0000-4000-8000-0000000000c3';
  await page.goto('/about/');
  await page.evaluate(async (learnerId) => {
    localStorage.setItem(
      'rfa-last-lesson',
      JSON.stringify({ id: 'p1-crank-01', title: 'Crank-powered waving rhino', step: 3, steps: 9 })
    );
    localStorage.setItem(
      `rfa-badge-wall-${learnerId}`,
      JSON.stringify({
        awards: [{ badge_id: 'cardboard-builder', awarded_at: '2026-12-01T10:00:00Z' }],
        grade: 4,
        records: [],
        seenAt: null
      })
    );
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('rfa-learners', 1);
      req.onupgradeneeded = () =>
        req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('sessions', 'readwrite');
        tx.objectStore('sessions').put({
          learnerId,
          nickname: 'Rhino Ranger',
          avatar: 'rocket',
          token: 'learner.token.sig',
          expiresAt: Math.floor(Date.now() / 1000) + 86400
        });
        tx.oncomplete = () => resolve();
      };
    });
    sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id: learnerId, at: Date.now() }));
  }, id);
  await page.goto('/');
  const me = page.getByTestId('home-me');
  await expect(me).toBeVisible();
  await expect(page.getByTestId('home-video')).toBeHidden();
  await expect(me.getByRole('heading', { level: 1 })).toHaveText('Hi, Rhino Ranger');
  const go = page.getByTestId('home-continue');
  await expect(go).toContainText('Crank-powered waving rhino');
  await expect(go).toContainText('Step 3 of 9');
  // The whole build ticket is the link (app pages revamp v1.1).
  await expect(go).toHaveAttribute('href', '/lessons/p1-crank-01/slides/');
  await expect(go).toContainText('CONTINUE');
  await expect(page.getByTestId('home-nugget')).toHaveAttribute(
    'href',
    /^\/nuggets\/[a-z0-9-]+\/$/
  );
  await expect(me.getByRole('img', { name: 'Cardboard Builder' })).toBeVisible();
  await expect(me.getByRole('link', { name: 'Code editor' })).toHaveAttribute('href', '/code/');
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: 'test-results/home-signed-in-360.png', fullPage: true });
});

// LP-10: the featured makers strip waits for the lawyer (§3.22): with home_featured_makers off it
// isn't in the page at all.
test('the featured makers strip is not in the page while its switch is off', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#badges-title')).toBeVisible();
  await expect(page.getByText('Featured makers appear in our monthly newsletter')).toHaveCount(0);
  await expect(page.locator('img[src="/badges/featured-maker.svg"]')).toHaveCount(0);
});
