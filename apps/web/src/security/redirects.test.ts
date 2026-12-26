// Guards public/_redirects: only rewrites (status 200) and moves (301) inside our own site, never a
// redirect to another domain; the newsletter archive months (NL-d1) land on the archive page,
// community projects (PL-b2) on the project page, and the old Junior addresses (JT-a2) on /junior/.
import { describe, expect, it } from 'vitest';
import redirectsFile from '../../public/_redirects?raw';

const rules = redirectsFile
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))
  .map((l) => l.split(/\s+/));

describe('rewrites', () => {
  it('stay inside the site; only the Junior moves change the address', () => {
    expect(rules.length).toBeGreaterThan(0);
    for (const [from, to, status] of rules) {
      expect(from).toMatch(/^\//);
      expect(to).toMatch(/^\/[^/]/);
      if (from?.includes('/code/junior/')) expect(status).toBe('301');
      else expect(status).toBe('200');
    }
  });

  it('send the old Junior pages to their place under /junior/ (junior-tab JT-a2)', () => {
    const moves = rules.filter(([from]) => from?.includes('/code/junior/'));
    expect(moves).toContainEqual(['/code/junior/*', '/junior/code/:splat', '301']);
    expect(moves).toContainEqual(['/:lang/code/junior/*', '/:lang/junior/code/:splat', '301']);
    // The catch-all comes after the pages that moved somewhere else, or it would win.
    const at = (from: string) => rules.findIndex(([f]) => f === from);
    for (const page of ['stories', 'parts', 'teacher']) {
      expect(moves).toContainEqual([`/code/junior/${page}/*`, `/junior/${page}/:splat`, '301']);
      expect(at(`/code/junior/${page}/*`)).toBeLessThan(at('/code/junior/*'));
      expect(at(`/:lang/code/junior/${page}/*`)).toBeLessThan(at('/:lang/code/junior/*'));
    }
  });

  it('send every archive month to the archive page', () => {
    expect(rules).toContainEqual(['/newsletter/:month/', '/newsletter-issue/', '200']);
    expect(rules).toContainEqual(['/:lang/newsletter/:month/', '/:lang/newsletter-issue/', '200']);
    expect(rules).toContainEqual(['/newsletter/:month/flipbook/', '/newsletter-issue/', '200']);
    expect(rules).toContainEqual(['/stem-brief/:month/', '/newsletter-issue/', '200']);
    expect(rules).toContainEqual(['/:lang/stem-brief/:month/', '/:lang/newsletter-issue/', '200']);
    expect(rules).toContainEqual([
      '/:lang/newsletter/:month/flipbook/',
      '/:lang/newsletter-issue/',
      '200'
    ]);
    expect(rules).toContainEqual(['/build/:month/learners/', '/build-issue/', '200']);
    expect(rules).toContainEqual(['/:lang/build/:month/learners/', '/:lang/build-issue/', '200']);
  });

  it('send every community project to the project page (project library PL-b2)', () => {
    expect(rules).toContainEqual(['/project/:id/', '/project-page/', '200']);
    expect(rules).toContainEqual(['/:lang/project/:id/', '/:lang/project-page/', '200']);
  });
});
