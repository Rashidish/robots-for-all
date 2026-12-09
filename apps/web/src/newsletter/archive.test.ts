import { describe, expect, it } from 'vitest';
import { archiveHref, cacheKey, loadArchive, monthFrom } from './archive';

const ARCHIVE = {
  month: '2026-12',
  issues: [
    { special: 0, title: 'December news', blocks: [], published_at: '2026-12-01T08:00:00Z' }
  ],
  months: ['2026-12']
};
const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v)
  };
};

describe('the newsletter archive (NL-d1)', () => {
  it('reads the month from the path or ?m=, and nothing else', () => {
    expect(monthFrom('/newsletter/2026-12/', '')).toBe('2026-12');
    expect(monthFrom('/zu/newsletter/2026-12/', '')).toBe('2026-12');
    expect(monthFrom('/newsletter-issue/', '?m=2027-01')).toBe('2027-01');
    expect(monthFrom('/newsletter/2026-13/', '')).toBeNull();
    expect(monthFrom('/newsletter-issue/', '?m=<b>')).toBeNull();
    expect(archiveHref('2026-12', 'zu')).toBe('/zu/newsletter/2026-12/');
  });

  it('keeps the month on the phone and shows it again with no signal', async () => {
    const store = memory();
    const online = (async () => Response.json(ARCHIVE)) as unknown as typeof fetch;
    expect(await loadArchive(online, store, '2026-12', 'en')).toEqual({
      archive: ARCHIVE,
      offline: false
    });
    expect(store.getItem(cacheKey('2026-12', 'en'))).toContain('December news');
    const down = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await loadArchive(down, store, '2026-12', 'en')).toEqual({
      archive: ARCHIVE,
      offline: true
    });
    expect(await loadArchive(down, store, '2026-11', 'en')).toBeNull();
  });
});
