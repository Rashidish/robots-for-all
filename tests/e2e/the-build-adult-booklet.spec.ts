// The Build TB-e2 (docs/specs/the-build.md TB-13, TB-14): the adult edition's Booklet to print.
// The month's issue comes from the public archive (/db/ is faked); its blocks are packed into A5
// pages after a cover and before a back page, padded to a multiple of 4 and imposed on A4.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const para = (n: number) =>
  `Paragraph ${n}: teachers and coaches can use this month's lessons with any class, ` +
  'and the parts cost less than a loaf of bread. Clubs can enter the competition before the end ' +
  'of the month, and families can try the activity at home with a cereal box and two straws.';
const blocks = [
  { type: 'headline', text: 'New lessons this month' },
  ...[1, 2, 3, 4].map((n) => ({ type: 'text', text: para(n) })),
  {
    type: 'items',
    items: Array.from({ length: 8 }, (_, i) => ({
      title: `Lesson ${i + 1}`,
      text: 'A crank, a cam and a cardboard rhino.',
      href: '/lessons/p1-crank-01/'
    }))
  },
  { type: 'headline', text: 'Competitions' },
  ...[5, 6, 7, 8, 9, 10].map((n) => ({ type: 'text', text: para(n) })),
  { type: 'button', text: 'See the competitions', href: '/competitions/' },
  { type: 'sponsor', text: 'This issue is supported by a made-up sponsor.' }
];
const ARCHIVE = {
  month: '2026-12',
  months: ['2026-12'],
  issues: [{ special: 0, title: 'Robots For All news: December 2026', blocks, published_at: '' }]
};

test.beforeEach(async ({ page }) => {
  await page.route('**/db/rest/v1/rpc/newsletter_archive', (route) =>
    route.fulfill({ json: ARCHIVE })
  );
});

test('the adult edition prints as an imposed booklet', async ({ page }) => {
  await page.goto('/newsletter-issue/?m=2026-12');
  // /newsletter/<month>/ is a Cloudflare rewrite of /newsletter-issue/, so open that directly.
  await expect(page.getByRole('link', { name: 'Booklet to print' })).toHaveAttribute(
    'href',
    '/newsletter/2026-12/?view=booklet&issue=0'
  );
  await page.goto('/newsletter-issue/?m=2026-12&view=booklet&issue=0');
  await expect(page.getByRole('heading', { name: 'Booklet to print' })).toBeVisible();

  const total = await page.locator('.apage').count();
  expect(total % 4).toBe(0);
  expect(total).toBeGreaterThanOrEqual(8);
  await expect(page.locator('.side')).toHaveCount(total / 2);
  await expect(page.getByText(`${total / 4} A4 sheets`)).toBeVisible();
  // The first side: the back page on the left, the cover on the right.
  const first = await page
    .locator('.side')
    .first()
    .locator('.apage')
    .evaluateAll((p) => p.map((e) => Number(e.getAttribute('data-page'))));
  expect(first).toEqual([total, 1]);
  // Every block is printed once, in order, and nothing overflows its page.
  const printed = await page
    .locator('.apage .body')
    .evaluateAll((bodies) =>
      bodies.flatMap((b) => [...b.querySelectorAll('.u-text')].map((p) => p.textContent ?? ''))
    );
  expect(new Set(printed).size).toBe(10);
  const over = await page
    .locator('.apage .body')
    .evaluateAll(
      (bodies) =>
        bodies.filter(
          (b) =>
            b.getBoundingClientRect().bottom >
            (b.parentElement?.getBoundingClientRect().bottom ?? 0) + 1
        ).length
    );
  expect(over).toBe(0);
  await expect(
    page.locator('.apage').filter({ hasText: 'robotsforall.org.za/competitions/' })
  ).toHaveCount(1);
  await expect(page.locator('.sheets')).toHaveAttribute('inert', '');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations).toEqual([]);

  await page.emulateMedia({ media: 'print' });
  const box = await page.locator('.side .halves').first().boundingBox();
  if (!box) throw new Error('no side');
  expect(Math.round(box.width)).toBe(1123);
  expect(Math.round(box.height)).toBe(794);
  await expect(page.getByRole('heading', { name: 'Newsletter archive' })).toBeHidden();
});
