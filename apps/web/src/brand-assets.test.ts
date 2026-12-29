// BRAND-2 part 2 (docs/brand.md §5b and §6): the site serves the owner's brand files unchanged,
// every icon in the map exists, and the header shows the logo file, never typed text.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import map from '../../../brand/icons/icons.json';
import { iconSvg, type IconName } from './brand-icons';

const root = join(__dirname, '../../..');
const read = (path: string) => readFileSync(join(root, path));

describe('brand files', () => {
  it.each([
    ['apps/web/public/icons/logo-color.svg', 'brand/logo/RFA_logo_horizontal_color_no-tagline.svg'],
    [
      'apps/web/public/icons/logo-reverse.svg',
      'brand/logo/RFA_logo_horizontal_reverse_no-tagline.svg'
    ],
    [
      'apps/web/public/icons/logo-stacked-reverse.svg',
      'brand/logo/RFA_logo_stacked_reverse_no-tagline.svg'
    ],
    ['apps/web/public/favicon.svg', 'brand/logo/RFA_mark_color.svg'],
    ['apps/web/public/thebuild/masthead.svg', 'brand/newsletter/the-build-masthead.svg'],
    ['apps/web/public/icons/icon-192.png', 'brand/logo/RFA_app_icon_192.png'],
    ['apps/web/public/icons/icon-512.png', 'brand/logo/RFA_app_icon_512.png'],
    ['apps/web/public/icons/apple-touch-icon.png', 'brand/logo/RFA_app_icon_180.png']
  ])('%s is %s', (served, source) => {
    expect(read(served).equals(read(source))).toBe(true);
  });

  it('serves no logo or icon file with scripts or outside links', () => {
    const svgs = [
      ...readdirSync(join(root, 'brand/logo')).map((f) => `brand/logo/${f}`),
      ...readdirSync(join(root, 'brand/icons')).map((f) => `brand/icons/${f}`)
    ].filter((f) => f.endsWith('.svg'));
    for (const file of svgs) {
      const text = read(file).toString();
      expect(text, file).not.toMatch(/<script|on[a-z]+=|href="(?!#)|<foreignObject/i);
    }
  });

  it('has every mapped icon, drawn in the current colour', () => {
    const files = readdirSync(join(root, 'brand/icons'));
    for (const icon of map.icons) {
      expect(files, icon.label).toContain(icon.file);
      const svg = iconSvg(icon.label.toLowerCase() as IconName);
      expect(svg).toContain('stroke="currentColor"');
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).not.toMatch(/#087e8b/i);
    }
  });

  it('shows the logo file in the header, not typed text', () => {
    // The header is petrol glass on every page (all pages revamp APR-1): the reverse logo.
    const header = read('apps/web/src/components/SiteHeader.astro').toString();
    expect(header).toContain('/icons/logo-reverse.svg');
    expect(header).not.toMatch(/<span>\{m\.app_name\(\)\}<\/span>/);
  });
});

// BRAND-2 part 3b2: badges and season art use the brand's colours (docs/brand.md §2.1), never the
// old cardboard browns or orange. Badges that picture real cardboard keep its tan.
const PALETTE = new Set([
  '#ffffff',
  '#0b2e33',
  '#06606a',
  '#087e8b',
  '#2d919c',
  '#52a5ae',
  '#74b9bd',
  '#0d6477',
  '#0e6f6c',
  '#5a6368',
  '#e1e4e6',
  '#f7c11a',
  '#ffe7a3',
  '#3b2e05'
]);
const CARDBOARD = new Set(['#c8925a', '#d9a066']);
describe('badge and season pictures', () => {
  const files = [
    ...readdirSync(join(root, 'content/badges'))
      .filter((f) => f.endsWith('.svg'))
      .map((f) => `content/badges/${f}`),
    ...readdirSync(join(root, 'content/seasons'))
      .filter((f) => f.endsWith('.svg'))
      .map((f) => `content/seasons/${f}`)
  ];
  it.each(files)('%s uses only brand colours', (file) => {
    const used = [
      ...read(file)
        .toString()
        .matchAll(/#[0-9a-f]{6}\b/gi)
    ].map((m) => m[0].toLowerCase());
    const allowed = (c: string) =>
      PALETTE.has(c) ||
      ((file.includes('cardboard') || file.includes('lever')) && CARDBOARD.has(c));
    expect(used.filter((c) => !allowed(c))).toEqual([]);
  });
});
