// The shared frame's header title and label (all pages revamp APR-1).
import { describe, expect, it } from 'vitest';
import { pageTitleFrom, sectionOf } from './frame';
import { LINE_ART_NAMES, lineArt } from './line-art';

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

describe('the line-art set (APR-6)', () => {
  it('has the five pictures, each a few paths inside the 120 × 80 box', () => {
    expect([...LINE_ART_NAMES]).toEqual(['mpho', 'car', 'gears', 'line-follower', 'nugget']);
    for (const name of LINE_ART_NAMES) {
      const paths = lineArt(name);
      expect(paths.length).toBeGreaterThan(1);
      for (const d of paths) {
        expect(d).toMatch(/^M/);
        const nums = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
        expect(Math.max(...nums)).toBeLessThanOrEqual(120);
      }
    }
  });
});
