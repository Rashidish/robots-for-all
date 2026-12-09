// Guards public/_redirects: only rewrites inside our own site (status 200), never a redirect to
// another domain, the newsletter archive months (NL-d1) land on the archive page, and community
// projects (PL-b2) on the project page.
import { describe, expect, it } from 'vitest';
import redirectsFile from '../../public/_redirects?raw';

const rules = redirectsFile
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))
  .map((l) => l.split(/\s+/));

describe('rewrites', () => {
  it('stay inside the site and keep the address as typed', () => {
    expect(rules.length).toBeGreaterThan(0);
    for (const [from, to, status] of rules) {
      expect(from).toMatch(/^\//);
      expect(to).toMatch(/^\/[^/]/);
      expect(status).toBe('200');
    }
  });

  it('send every archive month to the archive page', () => {
    expect(rules).toContainEqual(['/newsletter/:month/', '/newsletter-issue/', '200']);
    expect(rules).toContainEqual(['/:lang/newsletter/:month/', '/:lang/newsletter-issue/', '200']);
  });

  it('send every community project to the project page (project library PL-b2)', () => {
    expect(rules).toContainEqual(['/project/:id/', '/project-page/', '200']);
    expect(rules).toContainEqual(['/:lang/project/:id/', '/:lang/project-page/', '200']);
  });
});
