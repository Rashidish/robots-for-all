// BRAND-1 (docs/kit-design-rules.md §3, CLAUDE.md §10): learner-facing content, translations and
// site pages never say "LEGO" (we say "brick-system compatible"), and no micro:bit logo is served:
// no logo file, and the on-screen micro:bit draws a plain touch pad where the board has its logo.
// Planning documents (docs/, specs) are exempt. The served simulator is checked when it has been
// built (always in CI, after the simulator step: RFA_REQUIRE_SIMULATOR=1).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain ES module shared with the simulator build script
import { neutralLogo } from './neutral-logo.mjs';

const ROOT = join(import.meta.dirname, '..');
const TEXT = /\.(md|json|ts|astro|svelte|svg|html|css|js|mjs|txt|csv)$/;
const SKIP = new Set(['node_modules', 'dist', 'paraglide', '.astro', 'simulator']);

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

/** Everything a learner, teacher or parent can read: content, the public site and its assets. */
const PUBLIC = ['content', 'apps/web/src', 'apps/web/public', 'packages/blocks/src'];

function brandProblems(path: string, text: string): string[] {
  const out: string[] = [];
  text.split('\n').forEach((line, i) => {
    if (/\blego\b/i.test(line))
      out.push(`${path}:${i + 1}: says "LEGO"; say "brick-system compatible"`);
  });
  return out;
}

describe('brand words (BRAND-1)', () => {
  it('finds "LEGO" in any case, and nothing in "legal" or "Legoland"-free text', () => {
    expect(brandProblems('a.md', 'Works with LEGO bricks')).toHaveLength(1);
    expect(brandProblems('a.md', 'lego-style axle')).toHaveLength(1);
    expect(brandProblems('a.md', 'A legal note.\nBrick-system compatible.')).toEqual([]);
  });

  it('learner-facing content, translations and site pages never say "LEGO"', () => {
    const problems = PUBLIC.flatMap((dir) =>
      files(join(ROOT, dir))
        .filter((f) => TEXT.test(f) && !f.endsWith('brand-words.test.ts'))
        .flatMap((f) => brandProblems(relative(ROOT, f), readFileSync(f, 'utf8')))
    );
    expect(problems).toEqual([]);
  });

  it('serves no micro:bit logo file', () => {
    const logos = files(join(ROOT, 'apps/web/public'))
      .map((f) => relative(ROOT, f))
      .filter((f) => /micro[-_:. ]?bit[^/]*logo|logo[^/]*micro[-_:. ]?bit/i.test(f));
    expect(logos).toEqual([]);
  });
});

describe('the on-screen micro:bit (BRAND-1)', () => {
  const board = [
    '<svg>',
    ' <g id="Logo" transform="matrix(1 0 0 1 0 0)">',
    '  <rect class="outline" width="46" height="31"/>',
    '  <path class="no-edit" d="m32.8,28.4 H 13.3"/>',
    '  <path class="st12" d="m13.3 7.6"/>',
    ' </g>',
    ' <g id="ButtonA"><path d="m1 1"/></g>',
    '</svg>'
  ].join('\n');

  it('draws a plain touch pad in the Logo group, keeping its id and focus outline', () => {
    const out = neutralLogo(board) as string;
    expect(out).toContain('<g id="Logo" transform="matrix(1 0 0 1 0 0)">');
    expect(out).toContain('<rect class="outline" width="46" height="31"/>');
    expect(out).toContain('class="touch-pad"');
    expect(out).not.toMatch(/st12|no-edit/);
    expect(out).toContain('<g id="ButtonA"><path d="m1 1"/></g>');
  });

  it('fails loudly when upstream changes the board', () => {
    expect(() => neutralLogo('<svg></svg>')).toThrow(/no <g id="Logo">/);
  });

  it('the served simulator has no logo mark', () => {
    const dir = join(ROOT, 'apps/web/public/simulator');
    const { build } = JSON.parse(readFileSync(join(ROOT, 'apps/web/simulator.json'), 'utf8')) as {
      build: string;
      upstream: string;
    };
    const served = readdirSync(existsSync(dir) ? dir : ROOT)
      .filter((v) => v.endsWith(`-${build}`))
      .map((v) => join(dir, v, 'build', 'simulator.js'))
      .filter(existsSync);
    if (process.env['RFA_REQUIRE_SIMULATOR']) expect(served).not.toEqual([]);
    for (const file of served) {
      const js = readFileSync(file, 'utf8');
      const logo = /<g id="Logo"[^>]*>([\s\S]*?)<\/g>/.exec(js.replaceAll('\\n', '\n'));
      expect(logo?.[1]).toContain('touch-pad');
      expect(logo?.[1]).not.toMatch(/st1[0-2]|no-edit/);
    }
  });
});
