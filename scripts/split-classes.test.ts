// SPLIT-1 (CLAUDE.md §9.12, ADR-0029): build with the split in mind. docs/split-classes.json classes
// every app, package, top-level script, spec and migration as public or private, so the split in
// version 2 stays mechanical. This test fails when:
//   1. something new isn't listed (an app, package, script, spec, or a migration after the baseline);
//   2. public code imports a private part (an app, package or script classed private);
//   3. a public migration touches an object (table, view, function or type) that a private
//      migration made, or a migration after the baseline has no class.
// Migrations up to `baseline_until` are cut into a public and a private baseline in version 2 (M3).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
type Class = 'public' | 'private' | 'split';
interface Classes {
  apps: Record<string, Class>;
  packages: Record<string, Class>;
  scripts: Record<string, Class>;
  specs: Record<string, Class>;
  migrations: { baseline_until: string; classes: Record<string, Class> };
}
const CLASSES = JSON.parse(readFileSync(join(ROOT, 'docs/split-classes.json'), 'utf8')) as Classes;

const listed = (dir: string, filter: (name: string) => boolean = () => true) =>
  readdirSync(join(ROOT, dir))
    .filter((n) => !n.startsWith('.') && filter(n))
    .sort();

describe('every part has a class (SPLIT-1)', () => {
  const check = (what: string, names: string[], classes: Record<string, Class>) => {
    const missing = names.filter((n) => !classes[n]);
    expect(missing, `add these ${what} to docs/split-classes.json`).toEqual([]);
    const gone = Object.keys(classes).filter((n) => !names.includes(n));
    expect(gone, `${what} in docs/split-classes.json that no longer exist`).toEqual([]);
    for (const [n, c] of Object.entries(classes)) {
      expect(['public', 'private', 'split'], `${what} ${n}`).toContain(c);
    }
  };
  it('apps, packages, scripts and specs', () => {
    check('apps', listed('apps'), CLASSES.apps);
    check('packages', listed('packages'), CLASSES.packages);
    check('scripts', listed('scripts'), CLASSES.scripts);
    check('specs', listed('docs/specs'), CLASSES.specs);
  });

  it('only packages/db is split; apps, scripts and specs are one or the other', () => {
    const split = (c: Record<string, Class>) =>
      Object.entries(c)
        .filter(([, v]) => v === 'split')
        .map(([k]) => k);
    expect(split(CLASSES.packages)).toEqual(['db']);
    expect([...split(CLASSES.apps), ...split(CLASSES.scripts), ...split(CLASSES.specs)]).toEqual(
      []
    );
  });
});

const MIGRATIONS = 'packages/db/migrations';
const migrations = listed(MIGRATIONS, (n) => n.endsWith('.sql'));
const number = (file: string) => file.slice(0, 4);
const after = migrations.filter((f) => number(f) > CLASSES.migrations.baseline_until);

describe('migrations after the baseline have one class each (SPLIT-1)', () => {
  it('every migration after the baseline is listed as public or private', () => {
    const missing = after.filter((f) => {
      const c = CLASSES.migrations.classes[number(f)];
      return c !== 'public' && c !== 'private';
    });
    expect(missing, 'add these migrations to docs/split-classes.json').toEqual([]);
  });

  /** The objects a migration makes: create [or replace] table|view|function|type public.<name>. */
  const MAKES =
    /\bcreate\s+(?:or\s+replace\s+)?(?:materialized\s+)?(?:table|view|function|type)\s+(?:if\s+not\s+exists\s+)?public\.([a-z_][a-z0-9_]*)/gi;
  const made = (sql: string) => [...sql.matchAll(MAKES)].map((m) => (m[1] ?? '').toLowerCase());
  const sqlOf = (f: string) => readFileSync(join(ROOT, MIGRATIONS, f), 'utf8');

  it('a public migration never touches what a private migration made', () => {
    const privateObjects = new Set(
      after
        .filter((f) => CLASSES.migrations.classes[number(f)] === 'private')
        .flatMap((f) => made(sqlOf(f)))
    );
    const leaks = after
      .filter((f) => CLASSES.migrations.classes[number(f)] === 'public')
      .flatMap((f) => {
        const sql = sqlOf(f).toLowerCase();
        return [...privateObjects]
          .filter((o) => new RegExp(`\\bpublic\\.${o}\\b`).test(sql))
          .map((o) => `${f}: ${o}`);
      });
    expect(leaks).toEqual([]);
  });
});

const CODE = /\.(ts|mts|js|mjs|cjs|astro|svelte)$/;
const SKIP = new Set(['node_modules', 'dist', 'paraglide', '.astro', '.wrangler', 'simulator']);
function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  if (!statSync(dir).isDirectory()) return CODE.test(dir) ? [dir] : [];
  return readdirSync(dir).flatMap((name) => (SKIP.has(name) ? [] : files(join(dir, name))));
}
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;
const importsOf = (file: string) =>
  [...readFileSync(file, 'utf8').matchAll(IMPORT)]
    .map((m) => m[1] ?? '')
    .filter((s) => s.startsWith('.'))
    .map((s) =>
      relative(ROOT, resolve(dirname(file), s))
        .split(sep)
        .join('/')
    );

/** The class of the part a repository path belongs to, or null outside apps, packages and scripts. */
function classOf(path: string): Class | null {
  const [top, name] = path.split('/');
  if (!name) return null;
  if (top === 'apps') return CLASSES.apps[name] ?? null;
  if (top === 'packages') return CLASSES.packages[name] ?? null;
  if (top === 'scripts') return CLASSES.scripts[name] ?? null;
  return null;
}

describe('public code imports no private part (SPLIT-1)', () => {
  it('no public app, package or script imports one classed private', () => {
    const roots = [
      ...Object.entries(CLASSES.apps).map(([n, c]) => [`apps/${n}`, c] as const),
      ...Object.entries(CLASSES.packages).map(([n, c]) => [`packages/${n}`, c] as const),
      ...Object.entries(CLASSES.scripts).map(([n, c]) => [`scripts/${n}`, c] as const)
    ].filter(([, c]) => c !== 'private');
    const bad = roots.flatMap(([dir]) =>
      files(join(ROOT, dir)).flatMap((file) =>
        importsOf(file)
          .filter((target) => classOf(target) === 'private')
          .map((target) => `${relative(ROOT, file)} → ${target}`)
      )
    );
    expect(bad).toEqual([]);
  });
});
