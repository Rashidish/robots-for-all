// The Build TB-d1 (docs/specs/the-build.md TB-10, TB-11, TB-18): the flipbook on a 360 px phone
// (one page per screen, swipe and keys, focus on the new page's heading, "Page 2 of 8" said
// politely), spreads on a laptop with the Class screen button, the issue kept for no signal once
// opened, and the My magazines shelf. /db/ is faked; the cover rewrite (/build/<month>/learners/)
// is a Cloudflare rule, so the tests open /build-issue/?month=.
import { gzipSync } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';
import { SAMPLE } from '../../packages/thebuild/src/sample';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const ISSUE = {
  month: '2027-02',
  special: 0,
  number: 1,
  lang: 'en',
  learners: SAMPLE,
  pictures: {}
};
const SHELF = [
  {
    month: '2027-02',
    special: 0,
    number: 1,
    published_at: '2027-02-01T08:00:00Z',
    lang: 'en',
    cover_line: 'Robots on rhino patrol',
    cover: null,
    cover_alt: null
  }
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/build_issue')) return ok(ISSUE);
    if (path.endsWith('/rpc/build_shelf')) return ok(SHELF);
    return ok(path.includes('/rpc/') ? null : []);
  });
});

test('a phone shows one page at a time and turns by button, key and swipe', async ({ page }) => {
  await page.goto('/build-issue/?month=2027-02');
  const book = page.getByRole('region', { name: 'The Build · for learners' });
  await expect(book.locator('.page')).toHaveCount(1);
  await expect(book.getByRole('article', { name: /^Page 1 of 8/ })).toBeVisible();
  await expect(book.getByText('Page 1 of 8', { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await book.getByRole('button', { name: 'Next page' }).click();
  await expect(book.getByRole('article', { name: /^Page 2 of 8/ })).toBeVisible();
  await expect(book.getByText('Page 2 of 8', { exact: true }).last()).toBeAttached();
  await expect(page.locator('[aria-live="polite"]')).toHaveText('Page 2 of 8');
  // Focus goes to the new page's first heading.
  const focused = await page.evaluate(() => document.activeElement?.tagName);
  expect(focused).toMatch(/^H[12]$/);

  await page.keyboard.press('End');
  await expect(book.getByRole('article', { name: /^Page 8 of 8/ })).toBeVisible();
  await expect(book.getByRole('button', { name: 'Next page' })).toBeDisabled();
  await expect(book.getByRole('button', { name: 'Class screen' })).toBeHidden();
  await page.keyboard.press('Home');
  await expect(book.getByRole('article', { name: /^Page 1 of 8/ })).toBeVisible();
  await book.getByRole('button', { name: 'Go to page 7' }).click();
  await expect(book.getByRole('article', { name: 'Page 7 of 8: Mission board' })).toBeVisible();

  // Swipe right to left: the next page.
  const stage = page.locator('.stage');
  const box = await stage.boundingBox();
  if (!box) throw new Error('no stage');
  const y = box.y + 100;
  await stage.dispatchEvent('pointerdown', { clientX: box.x + 300, clientY: y });
  await stage.dispatchEvent('pointerup', { clientX: box.x + 80, clientY: y });
  await expect(book.getByRole('article', { name: /^Page 8 of 8/ })).toBeVisible();

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const results = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
  await page.screenshot({ path: 'test-results/build-flip-360.png' });
});

test('a laptop shows the booklet spreads and a Class screen button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/build-issue/?month=2027-02');
  const book = page.getByRole('region', { name: 'The Build · for learners' });
  await expect(book.locator('.page')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(book.locator('.page')).toHaveCount(2);
  await expect(page.locator('[aria-live="polite"]')).toHaveText('Pages 2 and 3 of 8');
  await expect(book.getByRole('button', { name: 'Class screen' })).toBeVisible();
  await expect(book.getByRole('button', { name: 'Go to page 4–5' })).toBeVisible();
  await page.screenshot({ path: 'test-results/build-flip-1280.png' });
});

test('an opened issue reads with no signal, and the shelf shows it kept', async ({ page }) => {
  await page.goto('/build-issue/?month=2027-02');
  await expect(page.getByRole('article', { name: /^Page 1 of 8/ })).toBeVisible();
  await page.goto('/build/');
  await expect(page.getByText('1 issue collected')).toBeVisible();
  const cover = page.getByRole('link', { name: /Issue 1 · February 2027/ });
  await expect(cover).toHaveAttribute('href', '/build/2027-02/learners/');
  await expect(cover).toContainText('On this device');
  await expect(page.getByText('Coming soon').first()).toBeVisible();

  await page.unroute('**/db/**');
  await page.route('**/db/**', (route) => route.abort());
  await page.goto('/build-issue/?month=2027-02');
  await expect(page.getByText('No signal: this is the copy kept on this device.')).toBeVisible();
  await expect(page.getByRole('article', { name: /^Page 1 of 8/ })).toBeVisible();
  await page.goto('/build/');
  await expect(
    page.getByText('No signal: these are the issues kept on this device.')
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /February 2027/ })).toBeVisible();
});

// TB-d2: the reading view and the text-only view (TB-12, TB-18).
test('a tapped story reads big, with A− A+, Next and Read to me', async ({ page }) => {
  // A phone voice for English that "reads" at once, so the highlight can be checked.
  await page.addInitScript(() => {
    const voice = { lang: 'en-ZA', localService: true, name: 'Test', default: true, voiceURI: 't' };
    const synth = {
      getVoices: () => [voice],
      speak: (u: SpeechSynthesisUtterance) =>
        setTimeout(() => u.onstart?.(new Event('start') as SpeechSynthesisEvent), 10),
      cancel: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        text: string;
        voice: unknown = null;
        lang = '';
        onstart: ((e: Event) => void) | null = null;
        onend: ((e: Event) => void) | null = null;
        onerror: ((e: Event) => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      }
    });
  });
  await page.goto('/build-issue/?month=2027-02');
  await page.getByRole('button', { name: 'Go to page 3' }).click();
  await page.getByText('A Grade 8 team at').click();
  const dialog = page.getByRole('dialog', { name: 'Taps that switch themselves off' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2 })).toBeFocused();
  await dialog.getByRole('button', { name: 'Bigger text' }).click();
  await expect(dialog).toHaveClass(/size-2/);
  await dialog.getByRole('button', { name: 'Read to me' }).click();
  await expect(dialog.locator('.now')).toHaveCount(1);
  await expect(dialog.getByRole('button', { name: 'Stop reading' })).toBeVisible();
  await dialog.getByRole('button', { name: /^Next From Limpopo to the world stage/ }).click();
  await expect(page.getByRole('dialog', { name: 'From Limpopo to the world stage' })).toBeVisible();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const results = await new AxeBuilder({ page })
      .include('dialog')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    await page.screenshot({ path: `test-results/build-read-${scheme}-360.png` });
  }
  // Escape goes back to the page, with focus on the story read last.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'From Limpopo to the world stage' })
  ).toBeFocused();
  // The text size is kept on this device.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveClass(/size-2/);
});

test('Read to me hides with no voice; Tab and Enter open a story', async ({ page }) => {
  await page.addInitScript(() => {
    const synth = {
      getVoices: () => [{ lang: 'fr-FR', localService: true }],
      speak: () => undefined,
      cancel: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth });
  });
  await page.goto('/build-issue/?month=2027-02');
  const cover = page.getByRole('heading', { level: 1, name: 'Robots on rhino patrol' });
  await cover.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Robots on rhino patrol' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Read to me' })).toHaveCount(0);
});

test('a large font opens the reading view first', async ({ page }) => {
  await page.addInitScript(() =>
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.fontSize = '150%';
    })
  );
  await page.goto('/build-issue/?month=2027-02');
  await expect(page.getByRole('dialog', { name: 'Robots on rhino patrol' })).toBeVisible();
});

test('the text-only view lists every story, light enough to load anywhere', async ({ page }) => {
  await page.goto('/build-issue/?month=2027-02');
  const link = page.getByRole('link', { name: 'Text only' });
  await expect(link).toHaveAttribute('href', '/build-issue/?month=2027-02&view=text');
  await link.click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Page 7 of 8: Mission board' })
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 3, name: 'Taps that switch themselves off' })
  ).toBeVisible();
  await expect(page.locator('.magazine')).toHaveCount(0);
  await expect(page.getByText('Show answers')).toBeVisible();
  // Under 100 KB as served (compressed), the pages' issue data from /db/ aside.
  const urls = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .concat(location.href)
      .filter((u) => !u.includes('/db/'))
  );
  let bytes = 0;
  for (const url of urls) bytes += gzipSync(await (await page.request.get(url)).body()).length;
  expect(bytes).toBeLessThan(100_000);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const results = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
  await page.getByRole('link', { name: 'Back to the magazine' }).click();
  await expect(page.getByRole('region', { name: 'The Build · for learners' })).toBeVisible();
});
