// Resilience and security RS-17 (docs/specs/resilience-security.md; RS-b1): personal data never in
// logs. The services and the site's server code don't write logs, apart from the lines listed
// here, each checked to carry no name, email, nickname, token or learner data. A new log line
// fails this test until it is added with its reason.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const CODE = /\.(ts|mts|js|mjs|astro|svelte)$/;
const SKIP = new Set(['node_modules', 'dist', 'paraglide', '.astro', '.wrangler', 'simulator']);
const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((name) => {
        if (SKIP.has(name)) return [];
        const path = join(dir, name);
        return statSync(path).isDirectory()
          ? walk(path)
          : CODE.test(name) && !/\.test\.ts$/.test(name)
            ? [path]
            : [];
      })
    : [];

/** The log lines allowed, by file and the line's text. */
const ALLOWED: Record<string, string[]> = {
  // Which Cloudflare Access check failed (not configured, no token, wrong app), never the email.
  'apps/admin/src/middleware.ts': ['console.warn(`Access refused: ${access.reason}`);']
};

const LOG = /\bconsole\.(log|info|warn|error|debug|trace|dir|table)\s*\(/;

describe('no personal data in logs (RS-17)', () => {
  it('writes no log line outside the list, in any service or the site', () => {
    const apps = readdirSync(join(ROOT, 'apps')).map((a) => join(ROOT, 'apps', a, 'src'));
    const packages = readdirSync(join(ROOT, 'packages')).map((p) =>
      join(ROOT, 'packages', p, 'src')
    );
    const found: string[] = [];
    for (const file of [...apps, ...packages].flatMap(walk)) {
      const rel = relative(ROOT, file);
      // Browser code logs only on the learner's own device, never to us: the site's pages and
      // components are left out; its server code (middleware) is checked.
      if (rel.startsWith('apps/web/src/') && rel !== 'apps/web/src/middleware.ts') continue;
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (!LOG.test(line)) continue;
        if (!(ALLOWED[rel] ?? []).includes(line.trim())) found.push(`${rel}: ${line.trim()}`);
      }
    }
    expect(found).toEqual([]);
  });
});
