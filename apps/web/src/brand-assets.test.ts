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
    ['apps/web/public/favicon.svg', 'brand/logo/RFA_mark_color.svg'],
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
    const header = read('apps/web/src/components/SiteHeader.astro').toString();
    expect(header).toContain('/icons/logo-color.svg');
    expect(header).toContain('/icons/logo-reverse.svg');
    expect(header).not.toMatch(/<span>\{m\.app_name\(\)\}<\/span>/);
  });
});
