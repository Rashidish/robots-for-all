// CI-1 (docs/next.md, docs/brand.md §2–§5b): the brand checks that keep pages on the corporate
// identity once a page has been brought to it.
// - Colours come from styles/tokens.css (and tokens-stage.css, the landing page's own). A colour written straight into a page, component or
//   style sheet is counted per file, and the count may only go down (brand-ci-baseline.json);
//   a new file has none. Pictures of real things keep their own colours (brand §2, 1.7): mark
//   such a line with the words "real colour" in a comment and it isn't counted.
// - Headings are ink, never petrol (§5b).
// - Text on a banner is 24 px or larger (§5b): no rule for banner text sets a smaller size.
// - Every page renders through the shared frame (BaseLayout, directly or through a component that
//   uses it), except print and projector views, which are listed in the baseline.
// - Icons come from the icon map (brand/icons/icons.json, §5b) through Icon.astro or iconSvg():
//   an <svg> written straight into a page or component is counted per file like colours, and may
//   only go down. Pictures and diagrams drawn in SVG (circuits, robot worlds, maps) mark the line
//   with the words "not an icon" in a comment. No icon library is installed.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import baseline from './brand-ci-baseline.json';

const ROOT = join(import.meta.dirname, '..');
const DIRS = ['apps/web/src', 'apps/admin/src'];
const STYLED = /\.(astro|svelte|css)$/;
const SKIP = new Set(['node_modules', 'dist', 'paraglide', '.astro']);

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const all = DIRS.flatMap((d) => files(join(ROOT, d)));
const styled = all.filter((f) => STYLED.test(f) && !/tokens(-[a-z]+)?\.css$/.test(f));
const rel = (f: string) => relative(ROOT, f).replace(/\\/g, '/');

/** Colours written straight in: #rgb, #rrggbb (and with alpha), rgb() and hsl() with numbers. */
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(\s*\d/gi;

export function colourCount(text: string): number {
  let n = 0;
  for (const line of text.split('\n')) {
    if (/real colour/i.test(line)) continue;
    // Not colours: comments (they name PRs such as #576), and links to ids such as href="#top".
    const cleaned = line
      .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?--!?>|(?:^|\s)\/\/.*$/g, '')
      .replace(/(?:href|url)\s*=?\s*\(?["']?#[\w-]+/gi, '');
    n += (cleaned.match(COLOUR) ?? []).length;
  }
  return n;
}

/** <svg> elements written straight in, except on lines marked "not an icon". */
export function svgCount(text: string): number {
  return text.split('\n').filter((line) => /<svg\b/.test(line) && !/not an icon/i.test(line))
    .length;
}

/**
 * The gold line-art set (all pages revamp APR-6, brand §12): pictures, not icons, drawn as inline
 * SVG in one component so they cost no request. Allowed one <svg> each, and nothing else.
 */
export const LINE_ART: Record<string, number> = {
  'apps/web/src/components/LineArt.astro': 2,
  'apps/web/src/components/LineArtSprite.astro': 1,
  // The revamp kit's own small icons (docs/design/revamp, v1.1), copied with its paths.
  'apps/web/src/components/RevampIcon.astro': 1
};

/** Icon sets that would bring icons from outside the map. */
const ICON_LIBRARIES =
  /^(?:lucide|@lucide\/|@iconify|@fortawesome\/|font-awesome|heroicons|@heroicons\/|react-icons|svelte-icons|@tabler\/icons|feather-icons|bootstrap-icons|@mdi\/|material-icons|@material-design-icons\/)/;

export function iconLibraries(pkg: { dependencies?: object; devDependencies?: object }): string[] {
  return [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})].filter(
    (name) => ICON_LIBRARIES.test(name)
  );
}

/** CSS rules in a file: its <style> blocks for .astro/.svelte, or the whole file for .css. */
export function cssOf(path: string, text: string): string {
  if (path.endsWith('.css')) return text;
  return [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
}

/** Each rule's selector and body, ignoring at-rule wrappers (their inner rules are kept). */
export function rules(css: string): { selector: string; body: string }[] {
  const out: { selector: string; body: string }[] = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    out.push({ selector: (m[1] as string).trim(), body: m[2] as string });
  }
  return out;
}

const PETROL =
  /(?<![-\w])color:\s*(?:var\(--color-(?:accent|link|banner[\w-]*|soft[\w-]*)\)|#(?:087e8b|06606a|0d6477|2d919c))/i;
const HEADING = /(?:^|[\s>+~,(])h[1-6]\b/i;

export function petrolHeadings(css: string): string[] {
  return rules(css)
    .filter((r) => r.selector.split(',').some((s) => HEADING.test(` ${s.trim()}`)))
    .filter((r) => PETROL.test(r.body))
    .map((r) => r.selector);
}

/** A font size under 24 px: px under 24, rem or em under 1.5, or a named small size. */
function small(size: string): boolean {
  const v = size.trim();
  const n = parseFloat(v);
  if (/^max\(/.test(v)) return false;
  if (/px$/.test(v)) return n < 24;
  if (/r?em$/.test(v)) return n < 1.5;
  if (/%$/.test(v)) return n < 150;
  return /small|smaller|var\(--text-(?:xs|sm|base)\)/.test(v);
}

export function smallBannerText(css: string): string[] {
  return rules(css)
    .filter((r) => /(?:^|[\s,])\.banner\b(?![\w-])/.test(r.selector))
    .filter((r) => {
      const size = /font-size:\s*([^;]+)/.exec(r.body)?.[1];
      return size !== undefined && small(size);
    })
    .map((r) => r.selector);
}

describe('brand checks (CI-1)', () => {
  const counts = baseline.colours as Record<string, number>;

  it('has no more colours written straight in than the baseline, and none in new files', () => {
    const over: string[] = [];
    for (const f of styled) {
      const n = colourCount(readFileSync(f, 'utf8'));
      const allowed = counts[rel(f)] ?? 0;
      if (n > allowed)
        over.push(`${rel(f)}: ${n} colours (allowed ${allowed}); use styles/tokens.css`);
    }
    expect(over).toEqual([]);
  });

  it('keeps the baseline current: a file that lost colours lowers its number', () => {
    const stale: string[] = [];
    for (const [file, allowed] of Object.entries(counts)) {
      const path = join(ROOT, file);
      const n = existsSync(path) ? colourCount(readFileSync(path, 'utf8')) : 0;
      if (n < allowed) stale.push(`${file}: now ${n}, baseline says ${allowed}`);
    }
    expect(stale).toEqual([]);
  });

  it('never colours a heading petrol', () => {
    const found = styled.flatMap((f) =>
      petrolHeadings(cssOf(f, readFileSync(f, 'utf8'))).map((s) => `${rel(f)}: ${s}`)
    );
    expect(found).toEqual([]);
  });

  it('keeps banner text 24 px or larger', () => {
    const found = styled.flatMap((f) =>
      smallBannerText(cssOf(f, readFileSync(f, 'utf8'))).map((s) => `${rel(f)}: ${s}`)
    );
    expect(found).toEqual([]);
  });

  it('renders every site page through the shared frame', () => {
    const framed = new Set(
      all
        .filter((f) => /components\/[^/]+\.astro$/.test(f))
        .filter((f) => /BaseLayout/.test(readFileSync(f, 'utf8')))
        .map((f) => f.split('/').pop() as string)
    );
    const outside = all
      .filter((f) => rel(f).startsWith('apps/web/src/pages/') && f.endsWith('.astro'))
      .filter((f) => {
        const text = readFileSync(f, 'utf8');
        if (/BaseLayout/.test(text)) return false;
        return ![...framed].some((c) => text.includes(`/${c}'`));
      })
      .map(rel)
      .filter((f) => !(baseline.unframed as string[]).includes(f));
    expect(outside).toEqual([]);
  });

  it('draws icons only from the icon map: no more inline <svg> than the baseline', () => {
    const svgs = baseline.svgs as Record<string, number>;
    const over: string[] = [];
    for (const f of all.filter((x) => /\.(astro|svelte)$/.test(x))) {
      const n = svgCount(readFileSync(f, 'utf8'));
      const allowed = svgs[rel(f)] ?? LINE_ART[rel(f)] ?? 0;
      if (n > allowed)
        over.push(`${rel(f)}: ${n} inline <svg> (allowed ${allowed}); use Icon.astro or iconSvg()`);
    }
    expect(over).toEqual([]);
    const stale = Object.entries(svgs).filter(([file, allowed]) => {
      const path = join(ROOT, file);
      return (existsSync(path) ? svgCount(readFileSync(path, 'utf8')) : 0) < allowed;
    });
    expect(stale.map(([file]) => `${file}: lower its svgs number`)).toEqual([]);
  });

  it('installs no icon library', () => {
    const manifests = [
      'package.json',
      ...['apps', 'packages'].flatMap((d) =>
        readdirSync(join(ROOT, d)).map((n) => `${d}/${n}/package.json`)
      )
    ].filter((p) => existsSync(join(ROOT, p)));
    const found = manifests.flatMap((p) =>
      iconLibraries(JSON.parse(readFileSync(join(ROOT, p), 'utf8'))).map((n) => `${p}: ${n}`)
    );
    expect(found).toEqual([]);
  });

  it('checks itself', () => {
    expect(svgCount('<svg viewBox="0 0 1 1">\n<svg class="map"> <!-- not an icon -->')).toBe(1);
    expect(iconLibraries({ dependencies: { 'lucide-svelte': '1', blockly: '1' } })).toEqual([
      'lucide-svelte'
    ]);
    expect(colourCount('a { color: #fff; } /* real colour */\nb { color: #087e8b }')).toBe(1);
    expect(colourCount('<a href="#top">')).toBe(0);
    expect(petrolHeadings('main h2 { color: var(--color-accent); }')).toEqual(['main h2']);
    expect(petrolHeadings('h2 { color: var(--color-text); }')).toEqual([]);
    expect(petrolHeadings('.h2x { color: var(--color-accent); }')).toEqual([]);
    expect(petrolHeadings('main > h1 { background-color: #2d919c; color: #fff; }')).toEqual([]);
    expect(smallBannerText('.banner p { font-size: 0.875rem; }')).toEqual(['.banner p']);
    expect(smallBannerText('.banner > * { font-size: max(1.5rem, 1em); }')).toEqual([]);
    expect(smallBannerText('.banner-close { font-size: 1rem; }')).toEqual([]);
  });
});
