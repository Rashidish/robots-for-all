// EMAIL-ROUTE (owner, 2026-12-27): mail comes in on robotsforall.co.za (Cloudflare Email Routing on a
// redirect-only domain), never on a subdomain of robotsforall.org.za, so nothing in the apps or the
// shared packages still names the old alerts subdomain (old migrations keep their comments).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const skip = new Set(['node_modules', 'dist', '.astro', '.wrangler', 'migrations']);

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    if (skip.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|astro|svelte|jsonc?|md)$/.test(name) ? [path] : [];
  });

describe('mail addresses (EMAIL-ROUTE)', () => {
  it('no app or package names the old alerts subdomain', () => {
    const old = ['alerts', 'robotsforall', 'org', 'za'].join('.');
    const found = [...files(join(root, 'apps')), ...files(join(root, 'packages'))].filter((f) =>
      readFileSync(f, 'utf8').includes(old)
    );
    expect(found).toEqual([]);
  });

  it('the notify Worker says where mail comes in', () => {
    const wrangler = readFileSync(join(root, 'apps/notify/wrangler.jsonc'), 'utf8');
    expect(wrangler).toContain('Email Routing on robotsforall.co.za');
  });
});
