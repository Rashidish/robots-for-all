// The drafts preview's wipe worker (docs/deploy.md §8a).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WIPE_HEADERS } from './precache';

const wipe = readFileSync(new URL('./wipe-template.js', import.meta.url), 'utf8');

describe('the wipe worker', () => {
  it('takes over at once, deletes every kept copy and removes itself', () => {
    expect(wipe).toContain('self.skipWaiting()');
    expect(wipe).toContain('caches.keys()');
    expect(wipe).toContain('caches.delete(key)');
    expect(wipe).toContain('self.registration.unregister()');
  });

  it('answers no requests and keeps nothing', () => {
    expect(wipe).not.toMatch(/addEventListener\(\s*'fetch'/);
    expect(wipe).not.toContain('caches.open');
  });

  it('never navigates open pages (that closed the page in testing)', () => {
    expect(wipe).not.toContain('navigate(');
  });
});

describe('the wipe headers', () => {
  it('clear the cache when a device checks /sw.js, and never keep the worker', () => {
    expect(WIPE_HEADERS).toContain('/sw.js');
    expect(WIPE_HEADERS).toContain('Clear-Site-Data: "cache"');
    expect(WIPE_HEADERS).toContain('! Cache-Control');
    expect(WIPE_HEADERS).toContain('Cache-Control: no-store');
  });
});
