// Resilience and security RS-14, RS-15: every GitHub Action is pinned to a commit SHA (a moved tag
// can't change what runs), each workflow starts read-only, and CODEOWNERS covers the paths that
// need the owner's review, each of which still exists.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const workflows = readdirSync(join(root, '.github/workflows'))
  .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
  .map((f) => ({ f, text: readFileSync(join(root, '.github/workflows', f), 'utf8') }));

describe('GitHub Actions', () => {
  it('pins every action to a full commit SHA with its version in a comment', () => {
    const bad: string[] = [];
    for (const { f, text } of workflows)
      for (const line of text.split('\n')) {
        const m = /^\s*-?\s*uses:\s*(\S+)(.*)$/.exec(line);
        if (!m) continue;
        const ref = m[1] ?? '';
        if (ref.startsWith('./')) continue; // an action in this repository
        if (!/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(ref) || !/#\s*v\d/.test(m[2] ?? ''))
          bad.push(`${f}: ${line.trim()}`);
      }
    expect(bad).toEqual([]);
  });

  it('starts every workflow with read-only permissions', () => {
    for (const { f, text } of workflows)
      expect(/^permissions:\s*\n\s+contents:\s*read/m.test(text), f).toBe(true);
  });

  it('never runs pull_request_target (it would run a fork’s change with our secrets)', () => {
    for (const { f, text } of workflows)
      expect(text.includes('pull_request_target'), f).toBe(false);
  });
});

describe('CODEOWNERS', () => {
  const text = readFileSync(join(root, '.github/CODEOWNERS'), 'utf8');
  const rules = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split(/\s+/));

  it('has no catch-all, so other green pull requests merge as before', () => {
    expect(rules.some(([p]) => p === '*' || p === '/' || p === '/**')).toBe(false);
  });

  it('names an owner on every line, and every path exists', () => {
    for (const [p, ...owners] of rules) {
      expect(owners.length, p).toBeGreaterThan(0);
      expect(existsSync(join(root, (p ?? '').replace(/^\//, ''))), p).toBe(true);
    }
  });

  it('covers migrations, Workers, sign-in and consent, and the back office’s grants', () => {
    const paths = rules.map(([p]) => p);
    for (const need of [
      '/.github/',
      '/packages/db/migrations/',
      '/apps/signin/',
      '/apps/helper/',
      '/functions/',
      '/apps/web/src/account/',
      '/apps/admin/src/lib/roles.ts',
      '/apps/admin/src/pages/modules/',
      '/packages/modules/'
    ])
      expect(paths, need).toContain(need);
    // Every Worker in apps/ except the site and the back office.
    for (const app of readdirSync(join(root, 'apps')))
      if (app !== 'web' && app !== 'admin') expect(paths, app).toContain(`/apps/${app}/`);
  });
});
