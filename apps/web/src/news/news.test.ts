import { describe, expect, it } from 'vitest';
import {
  type Issue,
  LATEST,
  markSeen,
  MUTE,
  safeHref,
  SEEN,
  showDot,
  sponsorLast,
  sponsorLogo,
  visibleBlocks
} from './news';

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    }
  };
}
const issue = (over: Partial<Issue> = {}): Issue => ({
  id: 'i1',
  month: '2026-12',
  special: 0,
  published_at: '2026-12-01T08:00:00+00:00',
  edition: 'child',
  title: 'December',
  blocks: [],
  ...over
});

describe('safeHref', () => {
  it('keeps links inside the site, with the language prefix', () => {
    expect(safeHref('/code/', true, '/zu')).toBe('/zu/code/');
    expect(safeHref('/', false)).toBe('/');
  });
  it('lets adults follow https links elsewhere, never learners', () => {
    expect(safeHref('https://www.education.gov.za/', false)).toBe('https://www.education.gov.za/');
    expect(safeHref('https://shop.example.com/', true)).toBeNull();
  });
  it('drops anything else', () => {
    for (const bad of ['//evil.example/', 'javascript:alert(1)', 'http://x.org/', '/\\evil'])
      expect(safeHref(bad, false)).toBeNull();
    expect(safeHref(undefined, false)).toBeNull();
  });
});

describe('visibleBlocks', () => {
  it('never shows a sponsor line in the child edition', () => {
    const blocks = [
      { type: 'text' as const, text: 'Hi' },
      { type: 'sponsor' as const, text: 'Thanks to' }
    ];
    expect(visibleBlocks(issue({ blocks }))).toEqual([blocks[0]]);
    expect(visibleBlocks(issue({ blocks, edition: 'adult' }))).toEqual(blocks);
  });
});

describe('the sponsor block (The Build TB-22)', () => {
  it('comes after the content, once', () => {
    const blocks = [
      { type: 'sponsor', text: 'First' },
      { type: 'text', text: 'Hi' },
      { type: 'sponsor', text: 'Second' }
    ];
    expect(sponsorLast(blocks).map((b) => b.text)).toEqual(['Hi', 'First']);
  });
  it('takes a logo from our own site only', () => {
    expect(sponsorLogo('/sponsors/local-business.webp')).toBe('/sponsors/local-business.webp');
    expect(sponsorLogo('https://elsewhere.example/a.png')).toBeNull();
    expect(sponsorLogo('/sponsors/../a.png')).toBeNull();
    expect(sponsorLogo(undefined)).toBeNull();
  });
});

describe('the new-issue dot', () => {
  it('shows for an issue newer than the last opened, until it is opened', () => {
    const s = memory();
    expect(showDot(s)).toBe(false);
    s.setItem(LATEST, '2026-12-01T08:00:00+00:00');
    expect(showDot(s)).toBe(true);
    markSeen(s, [issue()]);
    expect(s.getItem(SEEN)).toBe('2026-12-01T08:00:00+00:00');
    expect(showDot(s)).toBe(false);
    s.setItem(LATEST, '2027-01-01T08:00:00+00:00');
    expect(showDot(s)).toBe(true);
  });
  it('stays off when muted', () => {
    const s = memory();
    s.setItem(LATEST, '2026-12-01T08:00:00+00:00');
    s.setItem(MUTE, '1');
    expect(showDot(s)).toBe(false);
  });
});
