// The Build TB-c (docs/specs/the-build.md TB-1 to TB-4, TB-8): the learners' edition's eight A5
// pages with the made-up sample issue (drafts site only), the mission board pictures drawn at
// build time from content/worlds, and WCAG 2.2 AA on paper colours in both device modes.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('the sample issue shows the eight pages, fitting a 360 px phone', async ({ page }) => {
  await page.goto('/build/sample/');
  const pages = page.locator('.magazine .page');
  await expect(pages).toHaveCount(8);
  await expect(page.getByRole('article', { name: 'Page 7 of 8: Mission board' })).toContainText(
    'Four missions for February'
  );
  // Every mission opens its world in the simulator; no line leaves our app.
  const play = page.getByRole('article', { name: 'Page 7 of 8: Mission board' }).getByRole('link');
  await expect(play.first()).toHaveAttribute('href', '/code/#world=dark-tunnel');
  for (const href of await page
    .locator('.magazine a')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? '')))
    expect(href).toMatch(/^\/(?![/\\])/);
  // Screen readers (hand-off §3c): the cover line is the one h1, the masthead one named picture,
  // and the quiz answers wait behind Show answers.
  await expect(page.locator('.magazine').getByRole('heading', { level: 1 })).toHaveText(
    'Robots on rhino patrol'
  );
  await expect(page.getByRole('img', { name: 'The Build' })).toBeVisible();
  await expect(page.getByRole('img', { name: /^The Dark tunnel world: / })).toBeVisible();
  await expect(page.getByText('Show answers')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // Pages are paper: the same colours whatever the device's mode.
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const results = await new AxeBuilder({ page })
      .include('.magazine')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
});

test('mission board pictures are drawn from the published worlds', async ({ request }) => {
  const res = await request.get('/build/worlds/dark-tunnel.svg');
  expect(res.ok()).toBe(true);
  expect(res.headers()['content-type']).toContain('image/svg+xml');
  expect(await res.text()).toMatch(/^<svg [^>]*viewBox="0 0 480 192"/);
});

// Every template fits with its sample words 15% longer (hand-off v1.6 §3e.2), so a translation has
// room and the English limits can't be set too tight.
for (const sample of ['sample', 'special-sample'])
  test(`every page of ${sample} still fits with its words 15% longer`, async ({ page }) => {
    await page.goto(`/build/${sample}/`);
    const over = await page.evaluate(() => {
      const out: string[] = [];
      const walker = document.createTreeWalker(document.querySelector('.magazine') as Node, 4);
      const texts: Text[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
      for (const t of texts) {
        const s = t.data;
        if (s.trim().length < 12 || t.parentElement?.closest('.head, .foot, pre')) continue;
        t.data = `${s} ${s.slice(0, Math.ceil(s.length * 0.15))}`;
      }
      document.querySelectorAll<HTMLElement>('.magazine .page').forEach((pg, i) => {
        // The words must stay above the page foot (folio, or the back cover's logo), which sits
        // on the bottom edge whatever is above it.
        const foot = pg.querySelector(':scope > .foot, :scope > .back-foot');
        const bottom = foot ? foot.getBoundingClientRect().top : pg.getBoundingClientRect().bottom;
        let lowest = 0;
        pg.querySelectorAll<HTMLElement>('*').forEach((el) => {
          const style = getComputedStyle(el);
          if (
            el.tagName === 'IMG' ||
            style.position === 'absolute' ||
            el.closest('.foot, .back-foot')
          )
            return;
          lowest = Math.max(lowest, el.getBoundingClientRect().bottom);
        });
        if (lowest > bottom + 1) out.push(`page ${i + 1}: ${Math.round(lowest - bottom)} px over`);
      });
      return out;
    });
    expect(over).toEqual([]);
  });
