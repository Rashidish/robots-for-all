// The Build TB-j2 (docs/specs/the-build.md TB-20): the fit check by rendering on the drafts site.
// The back office links to /build/fit/ with the issue in the fragment; each page is drawn per
// language side by side and measured in the browser.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';
import { encodeFitLink } from '../../packages/thebuild/src/fit-link';
import { SAMPLE } from '../../packages/thebuild/src/sample';

test('the fit check draws each page per language and measures it', async ({ page }) => {
  const zu = structuredClone(SAMPLE);
  const first = zu.news[0];
  if (!first) throw new Error('the sample has news');
  first.body = 'Abafundi bakhe irobhothiyokuhambahambayamakhadibhodi.';
  zu.story.body = Array.from({ length: 3 }, () => zu.story.body).join('\n\n');
  const link = encodeFitLink({
    month: '2027-02',
    number: 1,
    editions: { en: SAMPLE, zu },
    pictures: ['cover', 'robot', 'story', 'maker']
  });
  await page.goto(`/build/fit/#${link}`);
  await expect(page.getByRole('status')).toContainText('Measured');
  await expect(page.locator('[data-fit]')).toHaveCount(16);
  await expect(page.locator('meter')).toHaveCount(16);
  // English fits; the isiZulu cover story runs over its page and the long word is named.
  await expect(page.locator('[data-fit="4-en"] .meter-line')).toHaveClass(/fits/);
  await expect(page.locator('[data-fit="4-zu"] .meter-line')).toHaveClass(/over/);
  await expect(page.locator('[data-fit="2-zu"] ul.wide')).toContainText(
    'irobhothiyokuhambahambayamakhadibhodi.'
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).include('h1, .fit .meter-line').analyze();
  expect(axe.violations).toEqual([]);
});

test('the fit check without a link says where to open it', async ({ page }) => {
  await page.goto('/build/fit/');
  await expect(page.getByRole('alert')).toContainText('Open this page from the back office');
});
