// Back-office How do I…? guides (guides spec GD-14, GD-d4c). The back office runs no page scripts,
// so its guides are a plain page (/help/): each step's words and a "Show me" link to the page
// that has the control, landing on it (#<control>, highlighted with :target). This Vite plugin
// builds `virtual:admin-guides` when the Worker is built: the guides in content/guides/admin,
// only their own English words (not all of content/i18n/en.json), and which page has each
// control (the `data-guide` ids in src/pages). The site's build checks every control and word.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';

export interface GuideStep {
  control: string;
  say: string;
}
export interface AdminGuide {
  id: string;
  kind: 'tour' | 'task';
  title: string;
  steps: GuideStep[];
  hint?: { at: string; say: string };
  status: 'draft' | 'in_review' | 'published';
  reviewed_by: string | null;
}
export interface ControlPage {
  route: string;
  /** False when the control is on a page for one item (e.g. one lesson): open the list. */
  exact: boolean;
}
export interface AdminGuides {
  guides: AdminGuide[];
  words: Record<string, string>;
  controls: Record<string, ControlPage>;
  /** Back-office guides on the withdrawn list (content/site/withdrawn.json) when it was built. */
  withdrawn: string[];
}

export const ADMIN_GUIDES = 'virtual:admin-guides';

/** "lessons/[id].astro" → { route: "/lessons/", exact: false }; "site.astro" → "/site/". */
export function routeOf(file: string): ControlPage {
  const parts = file.split(/[\\/]/).filter(Boolean);
  const last = (parts.pop() ?? '').replace(/\.astro$/, '');
  if (last !== 'index') parts.push(last);
  const dynamic = parts.findIndex((p) => p.startsWith('['));
  const kept = dynamic === -1 ? parts : parts.slice(0, dynamic);
  return { route: `/${kept.map((p) => `${p}/`).join('')}`, exact: dynamic === -1 };
}

/** Every data-guide id in the pages, with the page it is on. */
export function controlPages(sources: Record<string, string>): Record<string, ControlPage> {
  const out: Record<string, ControlPage> = {};
  for (const [file, text] of Object.entries(sources))
    for (const m of text.matchAll(/data-guide="([a-z-]+)"/g)) if (m[1]) out[m[1]] ??= routeOf(file);
  return out;
}

/** The words a guide uses (its title, steps and hint). */
export const guideKeys = (guide: Pick<AdminGuide, 'title' | 'steps' | 'hint'>): string[] => [
  guide.title,
  ...(guide.steps ?? []).map((s) => s.say),
  ...(guide.hint ? [guide.hint.say] : [])
];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? walk(f) : [f];
  });

/** The data for `virtual:admin-guides`, read from the repository. */
export function readAdminGuides(root: string): AdminGuides {
  const folder = join(root, 'content/guides/admin');
  const guides = readdirSync(folder)
    .filter((n) => n.endsWith('.json'))
    .sort()
    .map((n) => ({
      id: `admin-${n.replace(/\.json$/, '')}`,
      ...(JSON.parse(readFileSync(join(folder, n), 'utf8')) as Omit<AdminGuide, 'id'>)
    }));
  const en = JSON.parse(readFileSync(join(root, 'content/i18n/en.json'), 'utf8')) as Record<
    string,
    unknown
  >;
  const words = Object.fromEntries(
    guides.flatMap(guideKeys).map((k) => [k, typeof en[k] === 'string' ? en[k] : k])
  );
  const pagesDir = join(root, 'apps/admin/src/pages');
  const sources = Object.fromEntries(
    walk(pagesDir)
      .filter((f) => f.endsWith('.astro'))
      .map((f) => [relative(pagesDir, f).split(sep).join('/'), readFileSync(f, 'utf8')])
  );
  const list = JSON.parse(readFileSync(join(root, 'content/site/withdrawn.json'), 'utf8')) as {
    items: { type: string; id: string }[];
  };
  const withdrawn = list.items
    .filter((x) => x.type === 'guide' && x.id.startsWith('admin-'))
    .map((x) => x.id);
  return { guides, words, controls: controlPages(sources), withdrawn };
}

export function adminGuides(root: string): Plugin {
  const resolved = `\0${ADMIN_GUIDES}`;
  return {
    name: 'admin-guides',
    resolveId: (id: string) => (id === ADMIN_GUIDES ? resolved : undefined),
    load(id: string) {
      if (id !== resolved) return undefined;
      this.addWatchFile(join(root, 'content/guides/admin'));
      this.addWatchFile(join(root, 'content/site/withdrawn.json'));
      return `export default ${JSON.stringify(readAdminGuides(root))};`;
    }
  };
}
