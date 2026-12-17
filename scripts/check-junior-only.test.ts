// The Junior-only build check (junior-tab JT-2): which pages are Junior, which links leak.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error: a plain JavaScript build script without types
import { isJuniorItem, isJuniorPath, juniorLeaks } from './check-junior-only.mjs';

describe('Junior pages', () => {
  it('are the tab, its pages, phase 0 lessons and their Try at home, in every language', () => {
    for (const path of ['/junior/', '/junior/code/', '/zu/junior/stories/', '/lessons/j-robot-01/'])
      expect(isJuniorPath(path)).toBe(true);
    expect(isJuniorPath('/home/j-tap-01/')).toBe(true);
    for (const path of ['/', '/lessons/', '/lessons/p1-crank-01/', '/code/', '/zu/lessons/'])
      expect(isJuniorPath(path)).toBe(false);
  });

  it('may be linked at the tab home only', () => {
    expect(isJuniorItem('/junior/')).toBe(false);
    expect(isJuniorItem('/zu/junior/#top')).toBe(false);
    expect(isJuniorItem('/junior/code/#bee-to-flower')).toBe(true);
    expect(isJuniorItem('/zu/lessons/j-work-01/')).toBe(true);
    expect(isJuniorItem('/lessons/p1-crank-01/')).toBe(false);
  });
});

describe('leaks', () => {
  const root = mkdtempSync(join(tmpdir(), 'junior-only-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const page = (path: string, html: string) => {
    mkdirSync(join(root, path), { recursive: true });
    writeFileSync(join(root, path, 'index.html'), html);
  };

  it('finds a link from outside the tab, and allows links inside it and to its home', () => {
    page('', '<a href="/junior/">Junior</a>');
    page('junior/build', '<a href="/lessons/j-robot-01/">What is a robot?</a>');
    page('lessons/j-robot-01', '<a href="/junior/code/#bee">Bee</a>');
    expect(juniorLeaks(root)).toEqual([]);
    page(
      'lessons',
      '<a href="/lessons/p1-crank-01/">Rhino</a> <a href="/lessons/j-robot-01/">x</a>'
    );
    expect(juniorLeaks(root)).toEqual(['/lessons/ links to /lessons/j-robot-01/']);
  });
});
