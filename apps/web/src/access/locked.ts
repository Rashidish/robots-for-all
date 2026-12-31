// The server's check on the library pages (access and profile AP-5, ADR-0032; AP-a3b2). At build,
// every page that carries the Register free gate with the access_tiers switch on is listed in
// /access/locked.json, and _routes.json sends only those libraries' paths to the Pages Function,
// so the rest of the site stays plain static files (no Function call). The Function lets a listed
// page through when the phone has a valid "registered" cookie, and otherwise answers the built
// Register free to keep going page (403, never kept by the service worker or a cache).

/** Where the build writes the list, read by the Function from the site's own files. */
export const LOCKED_FILE = '/access/locked.json';
/** The page a refused visitor gets, per language (`/<lang>/keep-going/` for other languages). */
export const KEEP_GOING = '/keep-going/';

export interface LockedList {
  /** Page paths past the tries, each ending in "/", language prefix included. */
  pages: string[];
  /** The site's languages other than the source, as path prefixes are written ("zu"). */
  languages?: string[];
}

/** Does this built page carry the gate with the switch on (so the server refuses it too)? */
export const pageLocked = (html: string): boolean =>
  /<[^>]*\bdata-try-gate\b[^>]*\bdata-switch="on"/.test(html);

/** A built file's URL path: "lessons/x/index.html" → "/lessons/x/". */
export const pagePath = (file: string): string =>
  `/${file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '/')}`.replace(/\/+$/, '/');

/**
 * The paths the server refuses without the cookie: the locked pages, and for a lesson its data
 * file (/lessons/<id>.json), which holds its steps.
 */
export function lockedSet(list: LockedList): Set<string> {
  const out = new Set<string>();
  for (const p of list.pages) {
    out.add(p);
    const lesson = /^(\/[a-z]{2,3})?\/lessons\/([\w-]+)\/$/.exec(p);
    if (lesson) out.add(`${lesson[1] ?? ''}/lessons/${lesson[2]}.json`);
  }
  return out;
}

/** The request's path as the list has it: "/lessons/x" and "/lessons/x/index.html" → "/lessons/x/". */
export function requestKey(pathname: string): string {
  let p = pathname.replace(/\/index\.html$/, '/');
  if (!p.endsWith('/') && !/\.[a-z0-9]+$/i.test(p)) p += '/';
  return p;
}

/**
 * _routes.json for Cloudflare Pages: /db/ always, and each locked page's library (its first path
 * part, with the language prefix where it has one) only while something is locked; at most 100
 * rules, which a handful of libraries in a few languages stays well inside.
 */
export function routesFor(
  list: LockedList,
  languages: readonly string[]
): { version: 1; include: string[]; exclude: string[] } {
  const libs = new Set<string>();
  for (const p of list.pages) {
    const parts = p.split('/').filter(Boolean);
    const lang = parts[0] && languages.includes(parts[0]) && parts.length > 1 ? parts[0] : null;
    const lib = lang ? parts[1] : parts[0];
    if (lib) libs.add(lang ? `/${lang}/${lib}/*` : `/${lib}/*`);
  }
  const include = ['/db/*', ...[...libs].sort()];
  if (include.length > 100) throw new Error(`_routes.json would have ${include.length} rules`);
  return { version: 1, include, exclude: [] };
}

/** The language prefix of a path ("/zu/lessons/x/" → "/zu"), or "" for English. */
export const langPrefix = (key: string, languages: readonly string[]): string => {
  const m = /^\/([a-z]{2,3})\//.exec(key);
  return m?.[1] && languages.includes(m[1]) ? `/${m[1]}` : '';
};
