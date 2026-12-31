import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { langPrefix, lockedSet, pageLocked, pagePath, requestKey, routesFor } from './locked';
import { lockedFor } from './locked-build';

describe('pages the server refuses past the tries (ADR-0032, AP-a3b2)', () => {
  it('are the pages whose gate is on, never the drafts preview of it', () => {
    expect(pageLocked('<section class="try-gate" data-try-gate data-switch="on" hidden>')).toBe(
      true
    );
    expect(pageLocked('<section data-try-gate data-switch="off" data-drafts="yes">')).toBe(false);
    expect(pageLocked('<p>data-switch="on"</p>')).toBe(false);
  });

  it('are named by their path, with a lesson’s data file too', () => {
    expect(pagePath('lessons/p1-gear-01/index.html')).toBe('/lessons/p1-gear-01/');
    expect(pagePath('zu/machines/crank/index.html')).toBe('/zu/machines/crank/');
    const set = lockedSet({
      pages: ['/lessons/p1-gear-01/', '/zu/lessons/p1-gear-01/', '/machines/crank/']
    });
    expect([...set].sort()).toEqual([
      '/lessons/p1-gear-01.json',
      '/lessons/p1-gear-01/',
      '/machines/crank/',
      '/zu/lessons/p1-gear-01.json',
      '/zu/lessons/p1-gear-01/'
    ]);
  });

  it('match a request however its path is written', () => {
    expect(requestKey('/lessons/x')).toBe('/lessons/x/');
    expect(requestKey('/lessons/x/index.html')).toBe('/lessons/x/');
    expect(requestKey('/lessons/x.json')).toBe('/lessons/x.json');
  });

  it('send only their libraries to the Function', () => {
    const routes = routesFor(
      {
        pages: ['/lessons/a/', '/lessons/b/slides/', '/zu/lessons/a/', '/home/a/', '/machines/c/']
      },
      ['zu']
    );
    expect(routes.include).toEqual([
      '/db/*',
      '/home/*',
      '/lessons/*',
      '/machines/*',
      '/zu/lessons/*'
    ]);
    expect(routesFor({ pages: [] }, ['zu']).include).toEqual(['/db/*']);
  });

  it('keep their language for the page the server answers', () => {
    expect(langPrefix('/zu/lessons/a/', ['zu'])).toBe('/zu');
    expect(langPrefix('/lessons/a/', ['zu'])).toBe('');
    expect(langPrefix('/ai/x/', ['zu'])).toBe('');
  });
});

describe('the list written at build', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('lists the built pages whose gate is on', () => {
    dir = mkdtempSync(join(tmpdir(), 'locked-'));
    const page = (path: string, html: string) => {
      mkdirSync(join(dir, path), { recursive: true });
      writeFileSync(join(dir, path, 'index.html'), html);
    };
    page('lessons/a', '<p>open</p>');
    page('lessons/f', '<section data-try-gate data-switch="on"></section>');
    page('zu/lessons/f', '<section data-try-gate data-switch="on"></section>');
    page('machines/g', '<section data-try-gate data-switch="off"></section>');
    const { list, routes } = lockedFor(dir, ['zu']);
    expect(list).toEqual({ pages: ['/lessons/f/', '/zu/lessons/f/'], languages: ['zu'] });
    expect(routes.include).toEqual(['/db/*', '/lessons/*', '/zu/lessons/*']);
  });
});
