// Astro integration (access and profile AP-5, ADR-0032; AP-a3b2): after the build, lists the pages
// past the tries whose Register free gate is on (the access_tiers switch) in /access/locked.json,
// and writes _routes.json so that only /db/ and those libraries' paths call a Pages Function.
// With the switch off nothing is listed and only /db/ does, as before.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { LOCKED_FILE, pageLocked, pagePath, routesFor } from './locked';

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return htmlFiles(full);
    return name.endsWith('.html') ? [full] : [];
  });
}

/** The list and routes for a built site folder (exported for the test). */
export function lockedFor(root: string, languages: readonly string[]) {
  const pages = htmlFiles(root)
    .filter((f) => pageLocked(readFileSync(f, 'utf8')))
    .map((f) => pagePath(relative(root, f).split(sep).join('/')))
    .sort();
  return { list: { pages, languages: [...languages] }, routes: routesFor({ pages }, languages) };
}

export function lockedPages(languages: readonly string[]): AstroIntegration {
  return {
    name: 'robot-for-all:locked-pages',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const { list, routes } = lockedFor(root, languages);
        mkdirSync(join(root, 'access'), { recursive: true });
        writeFileSync(join(root, LOCKED_FILE.slice(1)), JSON.stringify(list));
        writeFileSync(join(root, '_routes.json'), `${JSON.stringify(routes, null, 2)}\n`);
        logger.info(
          `${list.pages.length} pages past the tries checked by the server; _routes.json: ${routes.include.join(' ')}`
        );
      }
    }
  };
}
