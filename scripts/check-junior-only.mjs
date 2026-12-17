// Junior tab JT-2: every Junior item is shown in the Junior tab only. Fails if a built page outside
// the Junior tab links to a Junior page. Junior pages are everything under /junior/, the phase 0
// lessons (/lessons/j-…/, with their slides and sheets) and their Try at home pages (/home/j-…/),
// in every language. Any page may link to the tab itself (/junior/), which is how people find it.
// Usage: node scripts/check-junior-only.mjs apps/web/dist
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? walk(f) : [f];
  });

/** A site path without its language prefix (/zu/lessons/ → /lessons/). */
export const withoutLang = (path) => path.replace(/^\/[a-z]{2,3}(?=\/)/, '');

/** True for a Junior page (the tab, its pages, the phase 0 lessons and their Try at home). */
export const isJuniorPath = (path) => /^\/(junior\/|lessons\/j-|home\/j-)/.test(withoutLang(path));

/** True for a link that must stay inside the Junior tab: a Junior page other than the tab's home. */
export const isJuniorItem = (href) => {
  const path = withoutLang(href.split(/[?#]/)[0] ?? '');
  return isJuniorPath(path) && path !== '/junior/';
};

/** Every link from a page outside the Junior tab to a Junior item, as "page links to href". */
export function juniorLeaks(root) {
  const problems = [];
  for (const file of walk(root).filter((f) => f.endsWith('.html'))) {
    const page = `/${relative(root, file).split(sep).join('/')}`.replace(/index\.html$/, '');
    if (isJuniorPath(page)) continue;
    const html = readFileSync(file, 'utf8');
    for (const m of html.matchAll(/\shref="(\/[^"]*)"/g)) {
      if (isJuniorItem(m[1])) problems.push(`${page} links to ${m[1]}`);
    }
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = juniorLeaks(process.argv[2] ?? 'apps/web/dist');
  if (problems.length) {
    console.error(
      `Junior items outside the Junior tab (junior-tab JT-2):\n- ${problems.join('\n- ')}`
    );
    process.exit(1);
  }
  console.log('Junior items are linked from the Junior tab only.');
}
