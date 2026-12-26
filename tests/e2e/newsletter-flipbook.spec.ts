// Newsletter NL-f (docs/specs/newsletter.md NL-20 to NL-26): the STEM Brief flipbook. A published
// adult issue from the public archive (/db/ is faked), without sign-in: pages turn by button,
// swipe or keys; the reading bar hides and comes back; items link into the app; the last page has
// three doors; the open and the PDF download are counted, nothing else.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const ARCHIVE = {
  month: '2026-12',
  months: ['2026-12'],
  issues: [
    {
      special: 0,
      title: 'STEM Brief: December 2026',
      published_at: '',
      pdf: '/newsletter/pdf/stem-brief-2026-12.pdf',
      blocks: [
        { type: 'text', text: 'A month of new lessons and the first regional competition.' },
        { type: 'headline', text: 'New lessons' },
        {
          type: 'items',
          items: [
            {
              title: 'Crank-powered waving rhino',
              text: 'A crank and a cardboard rhino.',
              href: '/lessons/p1-crank-01/'
            }
          ]
        },
        { type: 'headline', text: 'Wider world' },
        {
          type: 'items',
          items: [{ title: 'A science festival', href: 'https://example.org/festival' }]
        }
      ]
    }
  ]
};

test('the STEM Brief opens as a flipbook without sign-in', async ({ page }) => {
  const counted: unknown[] = [];
  await page.route('**/db/rest/v1/rpc/newsletter_archive', (route) =>
    route.fulfill({ json: ARCHIVE })
  );
  await page.route('**/db/rest/v1/rpc/newsletter_flipbook_count', (route) => {
    counted.push(route.request().postDataJSON());
    return route.fulfill({ json: true });
  });
  await page.goto('/newsletter-issue/?m=2026-12');
  // /newsletter/<month>/flipbook/ is a Cloudflare rewrite of /newsletter-issue/.
  await expect(page.getByRole('link', { name: 'Read as a flipbook' })).toHaveAttribute(
    'href',
    '/newsletter/2026-12/flipbook/'
  );
  await page.goto('/newsletter-issue/?m=2026-12&view=flipbook');

  await expect(page.getByRole('heading', { name: 'STEM Brief: December 2026' })).toBeVisible();
  await expect(page.locator('.where')).toHaveText('Page 1 of 5');
  await expect.poll(() => counted).toEqual([{ p_month: '2026-12', p_special: 0, p_what: 'open' }]);
  const bar = page.getByRole('navigation', { name: 'Reading bar' });
  await expect(bar.getByRole('link', { name: 'Explore Robots For All' })).toHaveAttribute(
    'href',
    '/'
  );
  await expect(bar.getByRole('link', { name: 'Back to the STEM Brief' })).toHaveAttribute(
    'href',
    '/newsletter/2026-12/'
  );
  await expect(page.getByRole('link', { name: 'Read as a page' })).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include('.flipbook').analyze()).violations.map((v) => v.id)
  ).toEqual([]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);

  // The contents jump to a section; its items link into the app.
  await page.getByRole('button', { name: 'New lessons' }).click();
  await expect(page.getByRole('heading', { name: 'New lessons' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Crank-powered waving rhino' })).toHaveAttribute(
    'href',
    '/lessons/p1-crank-01/'
  );
  // Keys turn the page; outside items link to their source.
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('link', { name: 'A science festival' })).toHaveAttribute(
    'href',
    'https://example.org/festival'
  );
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.locator('.where')).toHaveText('Page 3 of 5');
  await page.keyboard.press('End');
  await expect(page.getByRole('heading', { name: 'Where next?' })).toBeVisible();
  for (const [name, href] of [
    ['Lessons', '/lessons/'],
    ['Simulator', '/code/'],
    ['Events', '/competitions/'],
    ['For foundations', '/for-foundations/']
  ])
    await expect(page.locator('.doors').getByRole('link', { name })).toHaveAttribute('href', href);

  // The bar hides while reading and a tap on the page brings it back.
  await bar.getByRole('button', { name: 'Hide this bar' }).click();
  await expect(bar).toBeHidden();
  // Tap the page's heading: the doors on this page are links, which keep the bar hidden.
  await page.getByRole('heading', { name: 'Where next?' }).click();
  await expect(bar).toBeVisible();

  // The PDF comes from our own site and its download is counted.
  const pdf = bar.getByRole('link', { name: 'Download PDF' });
  await expect(pdf).toHaveAttribute('href', '/newsletter/pdf/stem-brief-2026-12.pdf');
  await page.route('**/newsletter/pdf/**', (route) =>
    route.fulfill({ body: '%PDF-1.4', contentType: 'application/pdf' })
  );
  await pdf.click();
  await expect.poll(() => counted.length).toBe(2);
  expect(counted[1]).toEqual({ p_month: '2026-12', p_special: 0, p_what: 'download' });
});

// NL-47, NL-48: a STEM Brief's cover carries the supporting line under the masthead and the cover
// line, no teasers; the whole cover opens the first page.
test('the STEM Brief cover shows its two fixed lines and opens the issue', async ({ page }) => {
  const issue = ARCHIVE.issues[0];
  const archive = {
    ...ARCHIVE,
    issues: [
      {
        ...issue,
        title: 'December news',
        brief: {
          title: 'STEM Brief: December 2026',
          blocks: issue?.blocks ?? [],
          cover: {
            supporting: 'Engineers start with cardboard',
            line: 'STEM is poorly delivered. This can be addressed.'
          }
        }
      }
    ]
  };
  await page.route('**/db/rest/v1/rpc/newsletter_archive', (route) =>
    route.fulfill({ json: archive })
  );
  await page.route('**/db/rest/v1/rpc/newsletter_flipbook_count', (route) =>
    route.fulfill({ json: true })
  );
  await page.goto('/newsletter-issue/?m=2026-12&view=flipbook');
  const cover = page.locator('.flipbook .page');
  await expect(
    page.getByRole('heading', { name: 'STEM is poorly delivered. This can be addressed.' })
  ).toBeVisible();
  await expect(cover.locator('[data-supporting-line]')).toHaveText(
    'Engineers start with cardboard'
  );
  await expect(cover.getByText('December 2026')).toBeVisible();
  // No teasers: no contents on the cover.
  await expect(cover.getByRole('button', { name: 'New lessons' })).toHaveCount(0);
  expect(
    (await new AxeBuilder({ page }).include('.flipbook').analyze()).violations.map((v) => v.id)
  ).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  // A tap anywhere on the cover opens the first page.
  await page.locator('[data-supporting-line]').click();
  await expect(page.locator('.where')).toHaveText('Page 2 of 5');
  await page.keyboard.press('Home');
  await page.getByRole('button', { name: 'Open the issue' }).click();
  await expect(page.locator('.where')).toHaveText('Page 2 of 5');
});
