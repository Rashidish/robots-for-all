// The brand gallery's page list and palette (CI-1b, scripts/gallery.mjs).
import { describe, expect, it } from 'vitest';
import { galleryHtml, palette, pickPages, routePattern, urlOf } from './gallery.mjs';

describe('brand gallery (CI-1b)', () => {
  it('turns page files into routes and picks one built page for each', () => {
    expect(routePattern('index.astro').test('/')).toBe(true);
    expect(routePattern('lessons/[id].astro').test('/lessons/p1-crank-01/')).toBe(true);
    expect(routePattern('lessons/[id].astro').test('/lessons/a/b/')).toBe(false);
    expect(routePattern('[...lang]/index.astro').test('/zu/')).toBe(true);
    expect(urlOf('index.html')).toBe('/');
    expect(urlOf('kit/index.html')).toBe('/kit/');
    expect(urlOf('404.html')).toBe('/404');
    const picked = pickPages(
      ['index.astro', 'lessons/[id].astro', 'kit.astro', 'gone.astro'],
      ['/', '/zu/lessons/b/', '/lessons/b/', '/lessons/a/', '/kit/']
    );
    expect(picked).toEqual([
      { file: 'index.astro', url: '/' },
      { file: 'kit.astro', url: '/kit/' },
      { file: 'lessons/[id].astro', url: '/lessons/a/' }
    ]);
  });

  it('reads the palette from the tokens and marks failed checks', () => {
    expect(palette(':root { --a: #087e8b; --b: #fff; }')).toEqual([
      'rgba(0, 0, 0, 0)',
      'rgb(8, 126, 139)',
      'rgb(255, 255, 255)'
    ]);
    const html = galleryHtml(
      [
        {
          file: 'kit.astro',
          url: '/kit/',
          image: 'p000.jpg',
          checks: { frame: true, width: false, ink: true, banner: true, palette: true, off: [] }
        }
      ],
      '2026-12-16 10:00'
    );
    expect(html).toContain('0 of 1 pages pass every check');
    expect(html).toContain('<li class="fail">✗ width</li>');
    expect(html).toContain('alt="The page /kit/ at 360 px"');
  });
});
