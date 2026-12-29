// The shared frame's header title and label (all pages revamp APR-1).
import { describe, expect, it } from 'vitest';
import { pageTitleFrom, sectionOf } from './frame';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LINE_ART_NAMES, lineArt, parseArt } from './line-art';

const ROOT = join(import.meta.dirname, '../../..');

describe('the header title (APR-1)', () => {
  it("is the text of the page's first <h1>", () => {
    expect(pageTitleFrom('<p>x</p><h1 data-a="b">Gears <span class="chip">New</span></h1>')).toBe(
      'Gears New'
    );
    expect(pageTitleFrom('<h1>Rock &amp; roll&nbsp;robots</h1>')).toBe('Rock & roll robots');
  });

  it('skips titles that keep their own place, and pages without one', () => {
    expect(pageTitleFrom('<h1 class="visually-hidden">Hidden</h1><h1>Seen</h1>')).toBe('Seen');
    expect(pageTitleFrom('<h1 class="landing-title">Stage</h1>')).toBeUndefined();
    expect(pageTitleFrom('<h2>No title</h2>')).toBeUndefined();
    expect(pageTitleFrom('<h1> </h1>')).toBeUndefined();
  });
});

describe('the header label (APR-1)', () => {
  it("names the part of the site by the path's first folder", () => {
    expect(sectionOf('/lessons/p1-crank-01/')).toBe('lessons');
    expect(sectionOf('/machines/')).toBe('machines');
    expect(sectionOf('/')).toBeUndefined();
    expect(sectionOf('/offline/')).toBeUndefined();
  });
});

describe('the line-art set (APR v1.1, docs/design/revamp/art)', () => {
  it("has the kit's five pictures, copied exactly from the kit", () => {
    expect([...LINE_ART_NAMES]).toEqual(['car', 'mpho', 'follower', 'nugget', 'gears']);
    for (const name of LINE_ART_NAMES) {
      const kit = readFileSync(join(ROOT, `docs/design/revamp/art/${name}.svg`), 'utf8');
      const ours = readFileSync(join(ROOT, `apps/web/src/revamp/art/${name}.svg`), 'utf8');
      expect(ours).toBe(kit);
      const art = lineArt(name);
      expect(art.viewBox).toMatch(/^0 0 2[24]0 1[3-6]0$/);
      expect(art.inner).not.toContain('<!--');
      expect(art.inner).toContain('pathLength="1"');
    }
  });

  it("keeps the line follower's dashed track out of the draw-in (its own dashes stay)", () => {
    const track = /<path[^>]*stroke-dasharray[^>]*>/.exec(lineArt('follower').inner)?.[0] ?? '';
    expect(track).not.toBe('');
    expect(track).not.toContain('pathLength');
    expect(parseArt('<svg viewBox="0 0 1 1"><circle r="1"/></svg>').inner).toBe(
      '<circle r="1" pathLength="1"/>'
    );
  });
});

describe('the line art leaves no comment behind (CodeQL)', () => {
  it('takes out every comment, nested, split or unclosed', () => {
    const { inner } = parseArt(
      '<svg viewBox="0 0 1 1"><!-- a --><path d="M0 0"/><!<!-- x -->-- y --><!-- open'
    );
    expect(inner).not.toContain('<!--');
    expect(inner).toContain('<path d="M0 0" pathLength="1"/>');
  });
});
