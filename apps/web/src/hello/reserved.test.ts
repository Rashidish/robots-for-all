// Staff kit SK-1 (spec §1): a staff page address can never clash with a site route. Every
// top-level page, folder in public/, rewrite and language must be on the reserved list, and the
// published staff pages must not use any of them.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import languages from '../../../../content/i18n/languages.json';
import { RESERVED_SLUGS, checkStaffFile } from '../../../../packages/settings/src/staff';
import { staffPages } from './pages';

const web = join(import.meta.dirname, '../..');
const pagesDir = join(web, 'src/pages');

/** The first part of every address the site serves outside a staff page. */
function routes(): string[] {
  const out = new Set<string>();
  for (const name of readdirSync(pagesDir)) {
    const base = name.replace(/\.(astro|ts|md)$/, '').replace(/\.(json|webmanifest|vcf)$/, '');
    if (base === '[hello]') continue; // the staff pages themselves
    if (base.startsWith('[')) {
      // A dynamic top-level route builds the literal names its getStaticPaths gives.
      const files =
        name.endsWith('.astro') || name.endsWith('.ts')
          ? [join(pagesDir, name)]
          : readdirSync(join(pagesDir, name)).map((f) => join(pagesDir, name, f));
      for (const f of files)
        for (const m of readFileSync(f, 'utf8').matchAll(/params:\s*\{\s*\w+:\s*'([a-z-]+)'/g))
          out.add(m[1] as string);
      continue;
    }
    if (base !== '404') out.add(base);
  }
  for (const name of readdirSync(join(web, 'public'))) {
    if (name.startsWith('_') || name.startsWith('.')) continue; // never a staff address
    out.add(name.replace(/\.[a-z]+$/, ''));
  }
  for (const line of readFileSync(join(web, 'public/_redirects'), 'utf8').split('\n')) {
    const m = /^\/([a-z-]+)\//.exec(line);
    if (m) out.add(m[1] as string);
  }
  for (const l of languages.languages) out.add(l.code);
  return [...out].sort();
}

describe('staff page addresses (SK-1)', () => {
  it('reserves every top-level route, public folder, rewrite and language', () => {
    const missing = routes().filter((r) => !RESERVED_SLUGS.includes(r));
    expect(missing).toEqual([]);
  });

  it('builds no staff page on a site address', () => {
    const taken = new Set(routes());
    for (const p of staffPages()) expect(taken.has(p.slug), p.slug).toBe(false);
  });

  it('refuses a staff file that uses a reserved address', () => {
    for (const slug of [
      'lessons',
      'code',
      'admin',
      'junior',
      'nuggets',
      'welcome',
      'brand',
      'zu'
    ]) {
      const problems = checkStaffFile({
        pages: [
          {
            slug,
            first_name: 'Thandi',
            surname: 'Mokoena',
            role: 'Coach',
            work_email: 'thandi@robotsforall.org.za',
            work_phone: null,
            status: 'active'
          }
        ]
      });
      expect(problems.map((p) => p.problem)).toEqual([`slug "${slug}" is a site address`]);
    }
  });
});
