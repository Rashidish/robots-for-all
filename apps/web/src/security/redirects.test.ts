// Guards public/_redirects: only rewrites inside our own site (status 200), never a redirect to
// another domain, and the newsletter archive months (NL-d1) land on the archive page.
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
});
