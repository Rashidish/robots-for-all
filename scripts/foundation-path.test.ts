// Foundations FO-48 (docs/specs/foundations.md): a foundation's workspace, programme and branded
// pages live on our own path (robotsforall.org.za/foundation/…), never on a subdomain or another
// domain. The foundation's pages, components and the lesson store link only to our own paths, and
// nothing routes a foundation to another host.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
      })
    : [];

const FOUNDATION_FILES = [
  ...walk(join(ROOT, 'apps/web/src/components')).filter((f) => /\/Foundation\w*\.svelte$/.test(f)),
  ...walk(join(ROOT, 'apps/web/src/account')).filter((f) => /\/foundation-[\w-]+\.ts$/.test(f)),
  ...walk(join(ROOT, 'apps/web/src/pages')).filter((f) => /\/foundation[^/]*(\/|\.astro$)/.test(f)),
  ...walk(join(ROOT, 'apps/lessonstore/src'))
].filter((f) => !f.endsWith('.test.ts'));

// A link or address to another host. Our own pages use paths; the one allowed host is ours.
const URL = /\bhttps?:\/\/(?!robotsforall\.org\.za[/'"`\s])[^\s'"`)]+/g;

describe('foundation pages stay on our path (FO-48)', () => {
  it('finds the foundation pages', () => {
    expect(FOUNDATION_FILES.length).toBeGreaterThan(10);
    expect(existsSync(join(ROOT, 'apps/web/src/pages/foundation.astro'))).toBe(true);
  });

  it('links to no other host', () => {
    const found = FOUNDATION_FILES.flatMap((f) =>
      (readFileSync(f, 'utf8').match(URL) ?? []).map((u) => `${relative(ROOT, f)}: ${u}`)
    );
    expect(found).toEqual([]);
  });

  it('routes no foundation to a subdomain or another domain', () => {
    const redirects = readFileSync(join(ROOT, 'apps/web/public/_redirects'), 'utf8');
    const lines = redirects.split('\n').filter((l) => /foundation|\/f\//i.test(l));
    expect(lines.filter((l) => /https?:\/\//.test(l))).toEqual([]);
  });
});
