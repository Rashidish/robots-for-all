// LIC-1 (CLAUDE.md §9.12, the open/closed boundary): the back office stays closed while the rest
// can be split off into a public repository before go-live (REPO-a to REPO-c).
//   1. Nothing outside apps/admin imports from apps/admin, and nothing public imports apps/helper
//      (ADR-0029: the AI helper stays private; only the back office and the private scripts may).
//   2. Shared packages import no app at all, so each can move to the public half on its own.
//   3. Back-office-only logic stays in apps/admin: the GitHub App that turns content changes into
//      pull requests (review and publishing), granting back-office roles, the review workflow and
//      bulk changes are not called from anywhere else. (packages/db holds the database functions
//      themselves and their tests; the module grants and packages of the modules spec join this
//      list when they are built.)
// Every package's licence is UNLICENSED (all rights reserved) until the public licence (REPO-c).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const CODE = /\.(ts|mts|js|mjs|cjs|astro|svelte)$/;
const SKIP = new Set(['node_modules', 'dist', 'paraglide', '.astro', '.wrangler', 'simulator']);

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : CODE.test(name) ? [path] : [];
  });
}

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;

/** The repository-relative paths a file imports (relative imports only; packages by name are npm's). */
export function imports(file: string, text: string): string[] {
  return [...text.matchAll(IMPORT)]
    .map((m) => m[1] ?? '')
    .filter((spec) => spec.startsWith('.'))
    .map((spec) =>
      relative(ROOT, resolve(dirname(file), spec))
        .split(sep)
        .join('/')
    );
}

/** Calls that belong to the back office only (point 3 above). */
const BACK_OFFICE_ONLY: [RegExp, string][] = [
  [/api\.github\.com/, 'the GitHub App (content changes as pull requests)'],
  [
    /['"`](?:grant|revoke)_role['"`]|\.(?:grant|revoke)_role\b|public\.(?:grant|revoke)_role\(/,
    'granting back-office roles'
  ],
  [/\bcontent_reviews\b/, 'the review workflow'],
  [/['"`]bulk_[a-z_]+['"`]/, 'bulk changes'],
  [
    /\bmodule_(?:org_settings|kind_defaults|switches)\b/,
    'granting modules (modules MOD-5 to MOD-9)'
  ],
  [
    /['"`](?:save|delete)_module_package['"`]|['"`]set_organisation_package['"`]/,
    'module packages (modules MOD-18, MOD-19)'
  ],
  [/['"`]module_report(?:_totals)?['"`]/, 'module reports (modules MOD-20)'],
  [
    /['"`]module_(?:limit|sub)_preview['"`]|['"`]module_limit_usage['"`]/,
    'limit previews and use (modules MOD-27, MOD-28)'
  ],
  [
    /['"`](?:emergency_stop_module|lift_emergency_stop|module_emergency_stops_list)['"`]/,
    'the emergency stop (modules MOD-29)'
  ]
];

export function backOfficeProblems(path: string, text: string): string[] {
  return BACK_OFFICE_ONLY.filter(([re]) => re.test(text)).map(
    ([, what]) => `${path}: ${what} belongs in apps/admin`
  );
}

const ALL = ['apps', 'packages', 'scripts', 'tests'].flatMap((d) => files(join(ROOT, d)));
const rel = (f: string) => relative(ROOT, f).split(sep).join('/');

describe('the open/closed boundary (LIC-1, CLAUDE.md §9.12)', () => {
  it('reads relative imports, static and dynamic', () => {
    const f = join(ROOT, 'apps/web/src/x.ts');
    expect(
      imports(f, `import a from '../../admin/src/lib/a';\nconst b = await import('./b');`)
    ).toEqual(['apps/admin/src/lib/a', 'apps/web/src/b']);
    expect(imports(f, `import { z } from 'zod';`)).toEqual([]);
  });

  it('nothing outside apps/admin imports from it', () => {
    const problems = ALL.filter((f) => !rel(f).startsWith('apps/admin/')).flatMap((f) =>
      imports(f, readFileSync(f, 'utf8'))
        .filter((p) => p === 'apps/admin' || p.startsWith('apps/admin/'))
        .map((p) => `${rel(f)} imports ${p}`)
    );
    expect(problems).toEqual([]);
  });

  it('nothing public imports apps/helper (ADR-0029)', () => {
    const privateFiles =
      /^(apps\/(admin|helper)\/|scripts\/(helper-safety|library-calibrate)\.ts$|scripts\/library-rule\.test\.ts$)/;
    const problems = ALL.filter((f) => !privateFiles.test(rel(f))).flatMap((f) =>
      imports(f, readFileSync(f, 'utf8'))
        .filter((p) => p === 'apps/helper' || p.startsWith('apps/helper/'))
        .map((p) => `${rel(f)} imports ${p}`)
    );
    expect(problems).toEqual([]);
  });

  it('shared packages import no app', () => {
    const problems = ALL.filter((f) => rel(f).startsWith('packages/')).flatMap((f) =>
      imports(f, readFileSync(f, 'utf8'))
        .filter((p) => p.startsWith('apps/'))
        .map((p) => `${rel(f)} imports ${p}`)
    );
    expect(problems).toEqual([]);
  });

  it('finds back-office-only calls', () => {
    expect(backOfficeProblems('a.ts', `fetch('https://api.github.com/repos')`)).toHaveLength(1);
    expect(backOfficeProblems('a.ts', `client.rpc('grant_role', {})`)).toHaveLength(1);
    expect(backOfficeProblems('a.ts', `client.rpc('my_classes')`)).toEqual([]);
  });

  it('keeps back-office-only logic in apps/admin', () => {
    const problems = ALL.filter((f) => {
      const p = rel(f);
      // The database's own functions and tests; tests elsewhere that check a call is refused.
      return (
        !p.startsWith('apps/admin/') && !p.startsWith('packages/db/') && !/\.test\.ts$/.test(p)
      );
    }).flatMap((f) => backOfficeProblems(rel(f), readFileSync(f, 'utf8')));
    expect(problems).toEqual([]);
  });

  it('every package is UNLICENSED (all rights reserved) until the public licence', () => {
    const manifests = [
      '.',
      ...['apps', 'packages'].flatMap((d) => readdirSync(join(ROOT, d)).map((n) => `${d}/${n}`))
    ]
      .map((d) => join(ROOT, d, 'package.json'))
      .filter((p) => existsSync(p));
    const wrong = manifests
      .map((p) => [rel(p), (JSON.parse(readFileSync(p, 'utf8')) as { license?: string }).license])
      .filter(([, l]) => l !== 'UNLICENSED');
    expect(wrong).toEqual([]);
    expect(readFileSync(join(ROOT, 'LICENSE'), 'utf8')).toMatch(/All rights reserved/);
  });
});
